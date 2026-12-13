#!/usr/bin/env bash
# Publica uma versão no servidor e volta para a anterior se o /saude não responder.
#
# Uso: publicar-no-servidor.sh <versao> <pacote.tar.gz>
#
# 1. Descompacta o pacote em versoes/<versao> e instala só as dependências de produção.
# 2. Troca o link "atual" para a versão nova e reinicia o serviço.
# 3. Chama o /api/v1/saude por até 60 segundos.
# 4. Se falhar, volta o link para a versão anterior, reinicia e sai com erro.
# 5. Guarda as 5 últimas versões.
#
# Roda como o usuário "publicador" (o do GitHub Actions), que pode escrever em versoes/
# e só pode usar o sudo para "systemctl restart appfinanceiro" (ver instalar.sh).
set -euo pipefail

RAIZ_APP="${RAIZ_APP:-/opt/appfinanceiro}"
URL_SAUDE="${URL_SAUDE:-http://127.0.0.1:3000/api/v1/saude}"
PRAZO_SAUDE="${PRAZO_SAUDE:-60}"
MANTER=5

erro() {
  echo "Erro: $*" >&2
  exit 1
}

[[ $# -eq 2 ]] || erro "uso: publicar-no-servidor.sh <versao> <pacote.tar.gz>"
versao="$1"
pacote="$2"
[[ "$versao" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || erro "nome de versão inválido: '$versao'."
[[ -f "$pacote" ]] || erro "não achei o pacote '$pacote'."

versoes="$RAIZ_APP/versoes"
destino="$versoes/$versao"
link="$RAIZ_APP/atual"
anterior="$(readlink "$link" || true)"

reiniciar() {
  sudo systemctl restart appfinanceiro
}

# Troca o link de uma vez (mv -T), para nunca existir um momento sem "atual".
apontar_para() {
  ln -sfn "$1" "$link.novo"
  mv -T "$link.novo" "$link"
}

# Responde 0 se o /saude respondeu dentro do prazo (uma tentativa a cada 2 segundos).
saude_ok() {
  local tentativa
  for ((tentativa = 0; tentativa < PRAZO_SAUDE / 2; tentativa++)); do
    if curl -fsS --max-time 2 "$URL_SAUDE" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

if [[ "$anterior" == "$destino" ]]; then
  echo "A versão $versao já está no ar. Nada a fazer."
  exit 0
fi

echo "Descompactando a versão $versao..."
mkdir -p "$versoes"
rm -rf "$destino.parcial" "$destino"
mkdir "$destino.parcial"
tar -xzf "$pacote" -C "$destino.parcial"
(cd "$destino.parcial" && pnpm install --prod --frozen-lockfile)
mv "$destino.parcial" "$destino"

echo "Ligando a versão $versao..."
apontar_para "$destino"
reiniciar

if saude_ok; then
  echo "A versão $versao está no ar e o /saude respondeu."
  # Apaga as mais velhas além das 5 últimas (nunca a que está no ar).
  mapfile -t velhas < <(
    find "$versoes" -mindepth 1 -maxdepth 1 -type d ! -name '*.parcial' -printf '%T@ %p\n' |
      sort -rn | tail -n +$((MANTER + 1)) | cut -d' ' -f2-
  )
  for velha in "${velhas[@]}"; do
    [[ "$velha" == "$destino" ]] || rm -rf "$velha"
  done
  rm -f "$pacote"
  exit 0
fi

echo "O /saude não respondeu em ${PRAZO_SAUDE} segundos com a versão $versao." >&2
if [[ -z "$anterior" ]]; then
  echo "Não há versão anterior para voltar. Veja o log: journalctl -u appfinanceiro -n 100" >&2
  exit 1
fi

# Só o código volta; o banco fica como a versão nova deixou (migração compatível: docs/processo.md, bloco 4).
apontar_para "$anterior"
reiniciar
rm -rf "$destino"
if saude_ok; then
  echo "Voltei para a versão $(basename "$anterior"), que respondeu no /saude." >&2
else
  echo "Voltei para a versão $(basename "$anterior"), mas o /saude também não respondeu." >&2
fi
echo "Veja o que deu errado: journalctl -u appfinanceiro -n 100" >&2
exit 1
