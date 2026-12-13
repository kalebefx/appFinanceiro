#!/usr/bin/env bash
# Teste do publicar-no-servidor.sh, numa pasta temporária e sem servidor de verdade.
# pnpm, sudo, curl e sleep são trocados por versões falsas no PATH:
# o /saude falso falha quando a versão em "atual" tem o arquivo saude-falha.
# Rodar: bash infra/publicar-no-servidor.test.sh
set -euo pipefail

pasta_infra="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$pasta_infra/publicar-no-servidor.sh"
falhas=0

# O script usa link simbólico, como no servidor. O Git Bash do Windows não cria um de verdade:
# lá o teste roda no CI (Linux).
sonda="$(mktemp -d)"
if ! ln -s "$sonda" "$sonda/link" 2>/dev/null || [[ ! -L "$sonda/link" ]]; then
  rm -rf "$sonda"
  echo "Este teste precisa de Linux (link simbólico de verdade). Ele roda no CI."
  exit 1
fi
rm -rf "$sonda"

conferir() {
  local descricao="$1" esperado="$2" obtido="$3"
  if [[ "$esperado" == "$obtido" ]]; then
    echo "  ok: $descricao"
  else
    echo "  FALHOU: $descricao (esperado: '$esperado', veio: '$obtido')"
    falhas=$((falhas + 1))
  fi
}

# Monta uma pasta temporária com a raiz do app e os comandos falsos.
preparar() {
  tmp="$(mktemp -d)"
  export RAIZ_APP="$tmp/app"
  mkdir -p "$RAIZ_APP/versoes" "$tmp/bin" "$tmp/pacotes"
  : >"$tmp/reinicios.log"

  cat >"$tmp/bin/pnpm" <<'FIM'
#!/usr/bin/env bash
echo "$PWD $*" >>"$RAIZ_APP/../pnpm.log"
FIM
  cat >"$tmp/bin/sudo" <<'FIM'
#!/usr/bin/env bash
echo "$*" >>"$RAIZ_APP/../reinicios.log"
FIM
  cat >"$tmp/bin/curl" <<'FIM'
#!/usr/bin/env bash
[[ ! -e "$RAIZ_APP/atual/saude-falha" ]]
FIM
  cat >"$tmp/bin/sleep" <<'FIM'
#!/usr/bin/env bash
exit 0
FIM
  chmod +x "$tmp/bin/"*
  export PATH="$tmp/bin:$PATH"
}

# Cria o pacote de uma versão; com "quebrada", o /saude falso falha nela.
pacote() {
  local versao="$1" estado="${2:-boa}"
  local origem="$tmp/origem-$versao"
  mkdir -p "$origem/apps/server"
  echo "$versao" >"$origem/apps/server/versao.txt"
  [[ "$estado" == "quebrada" ]] && : >"$origem/saude-falha"
  tar -czf "$tmp/pacotes/$versao.tar.gz" -C "$origem" .
  echo "$tmp/pacotes/$versao.tar.gz"
}

# Publica e guarda o código de saída sem parar o teste.
publicar() {
  set +e
  bash "$script" "$@" >"$tmp/saida.log" 2>&1
  codigo=$?
  set -e
}

atual() { basename "$(readlink "$RAIZ_APP/atual")"; }
reinicios() { wc -l <"$tmp/reinicios.log" | tr -d ' '; }

echo "primeira publicação, com /saude ok"
preparar
publicar v1 "$(pacote v1)"
conferir "sai sem erro" 0 "$codigo"
conferir "atual aponta para v1" v1 "$(atual)"
conferir "a versão foi descompactada" v1 "$(cat "$RAIZ_APP/atual/apps/server/versao.txt")"
conferir "instala só as dependências de produção" "1" "$(grep -c -- '--prod --frozen-lockfile' "$tmp/pnpm.log")"
conferir "reinicia o serviço uma vez" 1 "$(reinicios)"
conferir "reinicia o appfinanceiro" "systemctl restart appfinanceiro" "$(cat "$tmp/reinicios.log")"
rm -rf "$tmp"

echo "nova versão com /saude ok"
preparar
publicar v1 "$(pacote v1)"
publicar v2 "$(pacote v2)"
conferir "sai sem erro" 0 "$codigo"
conferir "atual aponta para v2" v2 "$(atual)"
conferir "a anterior continua guardada" yes "$([[ -d "$RAIZ_APP/versoes/v1" ]] && echo yes || echo no)"
rm -rf "$tmp"

echo "nova versão com /saude falhando volta para a anterior"
preparar
publicar v1 "$(pacote v1)"
publicar v2 "$(pacote v2 quebrada)"
conferir "sai com erro" 1 "$codigo"
conferir "atual voltou para v1" v1 "$(atual)"
conferir "reinicia na nova e de novo na anterior" 3 "$(reinicios)"
conferir "a versão quebrada não fica guardada" no "$([[ -d "$RAIZ_APP/versoes/v2" ]] && echo yes || echo no)"
conferir "diz que voltou" yes "$(grep -q 'Voltei para a versão v1' "$tmp/saida.log" && echo yes || echo no)"
rm -rf "$tmp"

echo "primeira publicação com /saude falhando sai com erro"
preparar
publicar v1 "$(pacote v1 quebrada)"
conferir "sai com erro" 1 "$codigo"
conferir "diz que não há versão anterior" yes "$(grep -q 'Não há versão anterior' "$tmp/saida.log" && echo yes || echo no)"
rm -rf "$tmp"

echo "guarda só as 5 últimas versões"
preparar
for n in 1 2 3 4 5 6; do
  publicar "v$n" "$(pacote "v$n")"
  touch -d "2026-12-0$n 12:00" "$RAIZ_APP/versoes/v$n"
done
publicar v7 "$(pacote v7)"
conferir "sai sem erro" 0 "$codigo"
conferir "ficam 5 versões" 5 "$(find "$RAIZ_APP/versoes" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' ')"
conferir "as mais velhas saem" "no no" "$([[ -d "$RAIZ_APP/versoes/v1" ]] && echo yes || echo no) $([[ -d "$RAIZ_APP/versoes/v2" ]] && echo yes || echo no)"
conferir "atual aponta para v7" v7 "$(atual)"
rm -rf "$tmp"

echo "versão com nome inválido é recusada"
preparar
publicar "../fora" "$(pacote v1)"
conferir "sai com erro" 1 "$codigo"
conferir "não cria o link atual" no "$([[ -e "$RAIZ_APP/atual" ]] && echo yes || echo no)"
rm -rf "$tmp"

if ((falhas > 0)); then
  echo "$falhas conferência(s) falharam."
  exit 1
fi
echo "Tudo certo."
