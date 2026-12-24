#!/usr/bin/env bash
# Prepara um servidor Ubuntu 24.04 para o appFinanceiro. Roda uma vez, como root, e pode rodar de novo
# sem estragar nada (cada passo confere antes de fazer).
#
# Uso: sudo bash instalar.sh <dominio>      ex.: sudo bash instalar.sh kalebe-financeiro.duckdns.org
#
# O passo a passo completo, com o que fazer antes e depois, está em infra/LEIA-ME.md.
set -euo pipefail

[[ $EUID -eq 0 ]] || {
  echo "Rode com sudo: sudo bash instalar.sh <dominio>" >&2
  exit 1
}
[[ $# -eq 1 ]] || {
  echo "Uso: sudo bash instalar.sh <dominio>" >&2
  exit 1
}

DOMINIO="$1"
[[ "$DOMINIO" =~ ^[a-z0-9.-]+$ ]] || {
  echo "Domínio inválido: '$DOMINIO'." >&2
  exit 1
}
PORTA=3000
RAIZ=/opt/appfinanceiro
PASTA_INFRA="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_EXEMPLO="$PASTA_INFRA/../.env.example"
export DEBIAN_FRONTEND=noninteractive

passo() { echo; echo "==> $*"; }

passo "Pacotes do sistema"
apt-get update -q
apt-get install -y -q ca-certificates curl gnupg debian-keyring debian-archive-keyring \
  apt-transport-https rclone unattended-upgrades sqlite3

passo "Atualizações de segurança sozinhas"
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'FIM'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
FIM

passo "Node 24"
if ! node --version 2>/dev/null | grep -q '^v24\.'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y -q nodejs
fi
node --version

passo "pnpm 10"
if ! pnpm --version 2>/dev/null | grep -q '^10\.'; then
  npm install -g pnpm@10
fi
pnpm --version

passo "Caddy"
if ! command -v caddy >/dev/null; then
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key |
    gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt \
    >/etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get install -y -q caddy
fi

passo "Usuários: appfinanceiro (roda o app, sem login) e publicador (recebe as versões do GitHub)"
id appfinanceiro >/dev/null 2>&1 ||
  useradd --system --home-dir "$RAIZ" --no-create-home --shell /usr/sbin/nologin appfinanceiro
id publicador >/dev/null 2>&1 || useradd --create-home --shell /bin/bash publicador
passwd -l publicador >/dev/null
install -d -m 700 -o publicador -g publicador /home/publicador/.ssh
touch /home/publicador/.ssh/authorized_keys
chown publicador:publicador /home/publicador/.ssh/authorized_keys
chmod 600 /home/publicador/.ssh/authorized_keys

# O publicador só pode reiniciar o serviço do app, e nada mais como root.
cat >/etc/sudoers.d/appfinanceiro-publicador <<'FIM'
publicador ALL=(root) NOPASSWD: /usr/bin/systemctl restart appfinanceiro
FIM
chmod 440 /etc/sudoers.d/appfinanceiro-publicador
visudo -cf /etc/sudoers.d/appfinanceiro-publicador

passo "Pastas em $RAIZ"
install -d -m 755 -o root -g root "$RAIZ"
install -d -m 755 -o publicador -g publicador "$RAIZ/versoes"
install -d -m 700 -o appfinanceiro -g appfinanceiro "$RAIZ/dados" "$RAIZ/backups"
# A configuração e o cache do rclone (backup no Drive), no HOME do appfinanceiro. O serviço só pode
# escrever nelas (ReadWritePaths); a configuração guarda o acesso ao Drive, então só o app lê.
install -d -m 755 -o root -g root "$RAIZ/.config" "$RAIZ/.cache"
install -d -m 700 -o appfinanceiro -g appfinanceiro "$RAIZ/.config/rclone" "$RAIZ/.cache/rclone"
# O link "atual" é trocado pelo publicador a cada versão, então a pasta raiz precisa deixá-lo escrever ali.
setfacl -m u:publicador:rwx "$RAIZ" 2>/dev/null || {
  apt-get install -y -q acl
  setfacl -m u:publicador:rwx "$RAIZ"
}

passo "O .env (só o appfinanceiro lê)"
if [[ ! -f "$RAIZ/.env" ]]; then
  [[ -f "$ENV_EXEMPLO" ]] || {
    echo "Não achei o .env.example em $ENV_EXEMPLO. Copie a pasta infra/ e o .env.example juntos." >&2
    exit 1
  }
  sed -e "s|^PORTA=.*|PORTA=$PORTA|" \
    -e "s|^CAMINHO_BANCO=.*|CAMINHO_BANCO=$RAIZ/dados/financeiro.db|" \
    -e "s|^PASTA_BACKUPS=.*|PASTA_BACKUPS=$RAIZ/backups|" \
    "$ENV_EXEMPLO" >"$RAIZ/.env"
  echo "Criei $RAIZ/.env. Preencha as chaves que faltam (ver LEIA-ME.md)."
fi
chown appfinanceiro:appfinanceiro "$RAIZ/.env"
chmod 600 "$RAIZ/.env"

passo "Serviço do app (systemd)"
install -m 644 "$PASTA_INFRA/appfinanceiro.service" /etc/systemd/system/appfinanceiro.service
systemctl daemon-reload
systemctl enable appfinanceiro >/dev/null

passo "Log do sistema: 30 dias, no máximo 200 MB"
# O journald apaga por arquivo inteiro: um arquivo por dia faz o prazo valer por dia, e não por mês.
install -d -m 755 /etc/systemd/journald.conf.d
cat >/etc/systemd/journald.conf.d/appfinanceiro.conf <<'FIM'
[Journal]
Storage=persistent
SystemMaxUse=200M
MaxRetentionSec=30day
MaxFileSec=1day
FIM
systemctl restart systemd-journald

passo "SSH só com chave e sem root"
cat >/etc/ssh/sshd_config.d/00-appfinanceiro.conf <<'FIM'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
FIM
sshd -t
systemctl reload-or-restart ssh

passo "Firewall: só 22, 80 e 443"
if [[ -f /etc/iptables/rules.v4 ]] && systemctl is-enabled netfilter-persistent >/dev/null 2>&1; then
  # Imagem da Oracle: ela já traz o iptables fechado (só o 22 aberto) e salvo no netfilter-persistent.
  # O ufw briga com essas regras, então abrimos o 80 e o 443 nelas mesmas, antes do REJECT.
  for porta in 80 443; do
    if ! iptables -C INPUT -p tcp -m state --state NEW --dport "$porta" -j ACCEPT 2>/dev/null; then
      linha="$(iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" { print $1; exit }')"
      iptables -I INPUT "${linha:-1}" -p tcp -m state --state NEW --dport "$porta" -j ACCEPT
    fi
  done
  netfilter-persistent save
  iptables -L INPUT -n --line-numbers
else
  # Outro Ubuntu (outra nuvem ou um PC com Linux): ufw.
  apt-get install -y -q ufw
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow 22/tcp
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable
  ufw status verbose
fi

passo "Caddy com HTTPS para $DOMINIO"
sed -e "s|{\$DOMINIO}|$DOMINIO|g" -e "s|{\$PORTA}|$PORTA|g" "$PASTA_INFRA/Caddyfile" >/etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy >/dev/null
systemctl reload-or-restart caddy

echo
echo "Pronto. Próximos passos no infra/LEIA-ME.md: preencher o .env, pôr a chave do publicador,"
echo "criar os Secrets no GitHub e abrir o 80 e o 443 nas regras da Oracle (Security List)."
