import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path

# Biblioteca gratuita para gerar QR Code localmente
try:
    import qrcode
except ImportError:
    qrcode = None
    print("Aviso: instale 'qrcode[pil]' para gerar a imagem do QR Code (pip install qrcode[pil]).")

# Biblioteca gratuita opcional para impressora térmica ESC/POS (USB / Rede)
try:
    from escpos.printer import Network, Usb
except ImportError:
    Network = None
    Usb = None


# ==========================================
# CONFIGURAÇÕES DA IMPRESSORA
# ==========================================
LARGURA_CUPOM = 32  # 32 caracteres para bobina 58mm | 48 para 80mm

# Modos: "SIMULACAO" (mostra no terminal + salva PNG do QR),
#        "REDE" (ESC/POS via IP/porta 9100),
#        "USB" (ESC/POS direto via Vendor/Product ID)
MODO_IMPRESSAO = "SIMULACAO"

PRINTER_IP = "192.168.0.100"
PRINTER_PORT = 9100
USB_VENDOR_ID = 0x04b8   # Ex.: Epson (ajuste para a sua)
USB_PRODUCT_ID = 0x0e15  # Ajuste para o modelo da sua impressora


def normalizar_ingresso(dado: dict) -> dict:
    """Aceita diferentes formatos de chave vindos do JSON do app TypeScript."""
    codigo = (
        dado.get("code")
        or dado.get("codigo")
        or dado.get("qrPayload")
        or dado.get("id")
        or "SEM-CODIGO"
    )
    evento = (
        dado.get("eventName")
        or dado.get("event_name")
        or dado.get("eventoNome")
        or dado.get("event")
        or "Evento"
    )
    comprador = (
        dado.get("buyerName")
        or dado.get("buyer_name")
        or dado.get("comprador")
        or "Consumidor Final"
    )
    valor = (
        dado.get("pricePaid")
        or dado.get("price_paid")
        or dado.get("price")
        or dado.get("valor")
        or 0.0
    )
    pagamento = (
        dado.get("paymentMethod")
        or dado.get("payment_method")
        or dado.get("pagamento")
        or "-"
    )
    assento = dado.get("seatLabel") or dado.get("seat_label") or dado.get("assento") or ""
    data_emissao = (
        dado.get("issuedAt")
        or dado.get("issued_at")
        or dado.get("dataVenda")
        or datetime.now().strftime("%d/%m/%Y %H:%M")
    )

    return {
        "codigo": str(codigo),
        "evento": str(evento),
        "comprador": str(comprador),
        "valor": float(valor),
        "pagamento": str(pagamento),
        "assento": str(assento),
        "data_emissao": str(data_emissao),
    }


def extrair_ingressos(conteudo) -> list[dict]:
    """Lê tanto um único ingresso quanto uma lista ou backup completo em JSON."""
    if isinstance(conteudo, list):
        return [normalizar_ingresso(item) for item in conteudo]

    if isinstance(conteudo, dict):
        # Se for um backup completo com a chave "tickets" ou "ingressos"
        if "tickets" in conteudo and isinstance(conteudo["tickets"], list):
            return [normalizar_ingresso(item) for item in conteudo["tickets"]]
        if "ingressos" in conteudo and isinstance(conteudo["ingressos"], list):
            return [normalizar_ingresso(item) for item in conteudo["ingressos"]]
        # Caso contrário, trata como um único ingresso
        return [normalizar_ingresso(conteudo)]

    return []


def formatar_texto_cupom(ing: dict) -> str:
    """Monta o texto do cupom térmico."""
    sep = "=" * LARGURA_CUPOM
    lin = "-" * LARGURA_CUPOM
    linhas = [
        sep,
        "TICKET DE INGRESSO".center(LARGURA_CUPOM),
        sep,
        f"Evento: {ing['evento'][:LARGURA_CUPOM - 8]}",
        f"Cliente: {ing['comprador'][:LARGURA_CUPOM - 9]}",
    ]
    if ing["assento"]:
        linhas.append(f"Assento: {ing['assento']}")
    linhas.extend([
        f"Pagamento: {ing['pagamento']}",
        f"Valor: R$ {ing['valor']:.2f}",
        f"Emissao: {ing['data_emissao'][:19]}",
        lin,
        f"CODIGO: {ing['codigo']}".center(LARGURA_CUPOM),
        sep,
    ])
    return "\n".join(linhas)


def salvar_qr_local(codigo: str, pasta_saida: str = "qr_impressos") -> str | None:
    """Gera e salva o QR Code em PNG localmente."""
    if qrcode is None:
        return None
    Path(pasta_saida).mkdir(exist_ok=True)
    nome_seguro = "".join(c for c in codigo if c.isalnum() or c in ("-", "_"))[:40]
    caminho = os.path.join(pasta_saida, f"qr_{nome_seguro}.png")
    img = qrcode.make(codigo)
    img.save(caminho)
    return caminho


def imprimir_escpos(ing: dict):
    """Envia texto + QR Code real direto para a impressora térmica ESC/POS."""
    texto = formatar_texto_cupom(ing)

    if MODO_IMPRESSAO == "REDE":
        if Network is None:
            raise RuntimeError("python-escpos não instalado.")
        p = Network(PRINTER_IP, port=PRINTER_PORT)
    elif MODO_IMPRESSAO == "USB":
        if Usb is None:
            raise RuntimeError("python-escpos não instalado.")
        p = Usb(USB_VENDOR_ID, USB_PRODUCT_ID)
    else:
        print("\n" + texto)
        qr_path = salvar_qr_local(ing["codigo"])
        if qr_path:
            print(f"[QR Code salvo localmente em: {qr_path}]\n")
        return

    p.text(texto + "\n")
    p.set(align="center")
    p.qr(ing["codigo"], size=6)
    p.text("\nApresente este QR Code na portaria\n\n\n")
    p.cut()


def processar_arquivo_json(caminho_json: str):
    with open(caminho_json, "r", encoding="utf-8") as f:
        conteudo = json.load(f)

    ingressos = extrair_ingressos(conteudo)
    if not ingressos:
        print(f"Nenhum ingresso encontrado em '{caminho_json}'.")
        return

    print(f"\nEncontrados {len(ingressos)} ingresso(s) em '{caminho_json}'.")
    for ing in ingressos:
        imprimir_escpos(ing)


def monitorar_pasta(pasta: str = "fila_impressao"):
    """Fica vigiando uma pasta: qualquer .json jogado lá é impresso e movido para 'impressos'."""
    Path(pasta).mkdir(exist_ok=True)
    pasta_feitos = Path(pasta) / "impressos"
    pasta_feitos.mkdir(exist_ok=True)

    print(f"Monitorando pasta '{pasta}/'... (Ctrl+C para sair)")
    print("Jogue qualquer arquivo .json de ingresso nessa pasta para imprimir.\n")

    try:
        while True:
            for arquivo in Path(pasta).glob("*.json"):
                try:
                    processar_arquivo_json(str(arquivo))
                    destino = pasta_feitos / f"{int(time.time())}_{arquivo.name}"
                    arquivo.rename(destino)
                except Exception as e:
                    print(f"Erro ao processar {arquivo.name}: {e}")
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nMonitoramento encerrado.")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        # Uso direto: python pdv_print_json.py ingresso.json
        processar_arquivo_json(sys.argv[1])
    else:
        # Uso contínuo: monitora a pasta fila_impressao/
        monitorar_pasta()
