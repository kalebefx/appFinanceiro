# Servidor na Oracle · passo a passo

Como pôr o appFinanceiro no ar numa máquina Ubuntu 24.04 (a ARM Always Free da Oracle) e ligar a publicação automática. Serve também para subir de novo numa máquina nova (`docs/seguranca-e-operacao.md`, bloco 3).

Quem roda os comandos é o dono do servidor. Senha, chave e token nunca entram no repositório, no chat nem em log: ficam no `.env` do servidor, no Bitwarden e nos *Secrets* do GitHub.

## O que tem nesta pasta

| Arquivo | Para quê |
| --- | --- |
| `instalar.sh` | Prepara a máquina uma vez (pode rodar de novo sem estragar nada) |
| `Caddyfile` | HTTPS do domínio do DuckDNS, a tela e a API (`/api/*` → `localhost:3000`), com HSTS |
| `appfinanceiro.service` | O serviço do systemd que roda o servidor como o usuário `appfinanceiro` |
| `publicar-no-servidor.sh` | Publica uma versão, confere o `/api/v1/saude` por até 60 s e volta para a anterior se falhar |
| `publicar-no-servidor.test.sh` | O teste do script acima (roda no CI, em Linux) |

## Como fica a máquina

```
/opt/appfinanceiro/
├── .env              chaves do app (dono appfinanceiro, permissão 600)
├── atual -> versoes/<versão no ar>
├── versoes/          as 5 últimas versões (dono publicador)
├── dados/            o banco SQLite (dono appfinanceiro, 700)
└── backups/          cópias locais antes de ir para o Drive (dono appfinanceiro, 700)
```

- **`appfinanceiro`**: roda o app. Sem senha e sem login.
- **`publicador`**: o usuário que o GitHub Actions usa para mandar cada versão. Entra só com a chave de deploy e só pode usar o `sudo` para `systemctl restart appfinanceiro`.
- O SSH não aceita senha nem `root`. Só as portas 22, 80 e 443 ficam abertas, no firewall da Oracle e no da máquina.
- Atualizações de segurança do Ubuntu entram sozinhas (`unattended-upgrades`).

## Antes: a Tarefa 0

A máquina já existe, `ssh ubuntu@<ip>` entra só com a chave e o subdomínio do DuckDNS aponta para o IP.

## 1. Abrir o 80 e o 443 nas regras da Oracle

A Oracle tem dois firewalls: o da rede (a *Security List*, no painel) e o da própria máquina (o `iptables`, que o `instalar.sh` ajusta). Sem abrir no painel, o HTTPS não chega.

1. No painel da Oracle: **Networking → Virtual Cloud Networks →** a rede da máquina **→ Subnets →** a subnet pública **→ Security Lists → Default Security List**.
2. **Add Ingress Rules**, duas vezes:
   - Source CIDR `0.0.0.0/0`, IP Protocol `TCP`, Destination Port Range `80`, descrição "HTTP (Caddy redireciona)".
   - Source CIDR `0.0.0.0/0`, IP Protocol `TCP`, Destination Port Range `443`, descrição "HTTPS".
3. Conferir que a lista só tem o 22, o 80 e o 443 abertos para `0.0.0.0/0` (e as regras de ICMP que a Oracle já põe). Apagar qualquer outra porta.

> **Por que não o `ufw` na Oracle:** a imagem Ubuntu da Oracle já vem com o `iptables` fechado (só o 22 aberto) e salvo no `netfilter-persistent`; ligar o `ufw` por cima briga com essas regras. Então, na Oracle, o `instalar.sh` abre o 80 e o 443 nas regras que já existem. Em outro Ubuntu (outra nuvem, um PC com Linux), ele usa o `ufw`.

## 2. Rodar o `instalar.sh`

Na máquina, como o usuário `ubuntu`:

```bash
git clone https://github.com/kalebefx/appFinanceiro.git
sudo bash appFinanceiro/infra/instalar.sh <seu-subdominio>.duckdns.org
```

No fim, ele mostra as regras do firewall. Se algo der erro, o script para na hora e diz em qual passo.

## 3. Preencher o `.env`

O `instalar.sh` já deixou `PORTA`, `CAMINHO_BANCO` e `PASTA_BACKUPS` preenchidos. As chaves (por enquanto as do backup, que entram na Tarefa 11) vêm do Bitwarden:

```bash
sudo -u appfinanceiro nano /opt/appfinanceiro/.env
```

Depois de salvar, guardar uma cópia do `.env` inteiro no Bitwarden.

## 4. Chave do publicador (deploy)

No **seu PC**, crie uma chave só para o deploy, sem senha (o GitHub precisa usá-la sozinho):

```bash
ssh-keygen -t ed25519 -N "" -C "deploy appfinanceiro" -f ~/.ssh/appfinanceiro-deploy
```

Ponha a parte **pública** na máquina:

```bash
cat ~/.ssh/appfinanceiro-deploy.pub | ssh ubuntu@<ip> "sudo tee -a /home/publicador/.ssh/authorized_keys"
```

Teste: `ssh -i ~/.ssh/appfinanceiro-deploy publicador@<ip> true` tem que entrar sem pedir nada. Guarde a parte **privada** no Bitwarden.

## 5. Secrets no GitHub

No repositório: **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Valor |
| --- | --- |
| `SSH_CHAVE_DEPLOY` | o conteúdo inteiro de `~/.ssh/appfinanceiro-deploy` (a privada, com as linhas `BEGIN` e `END`) |
| `SSH_HOST` | o subdomínio do DuckDNS (ou o IP) |
| `SSH_USUARIO` | `publicador` |

Depois, apague a chave privada do PC (ela fica no Bitwarden). Enquanto os três *Secrets* não existirem, o workflow **Publicar** termina verde, com o aviso "Publicação pulada", sem tentar nada.

## 6. Primeira publicação

Qualquer merge na `main` publica, depois do CI verde. Para publicar sem esperar um merge, rode de novo o último CI da `main` (**Actions → CI → Re-run all jobs**): o Publicar dispara depois dele.

Para conferir:

```bash
curl https://<seu-subdominio>.duckdns.org/api/v1/saude     # { "ok": true }
```

## 7. A senha do app e o UptimeRobot

- A senha do app é criada no servidor, por um comando que lê a senha do terminal sem mostrar (pelo menos 12 caracteres; vale uma frase). A senha nunca vai na linha do comando, para não ficar no histórico. Rode como o usuário do app, que é quem lê o `.env` e o banco:

  ```bash
  cd /opt/appfinanceiro/atual/apps/server
  sudo -u appfinanceiro node dist/definir-senha.js --env /opt/appfinanceiro/.env
  ```

  O mesmo comando troca uma senha esquecida, e fecha todas as sessões abertas. No PC, o equivalente é `pnpm --filter @appfinanceiro/server senha`, que lê o `.env` da raiz do repositório.
- No UptimeRobot: monitor HTTP(s) em `https://<seu-subdominio>.duckdns.org/api/v1/saude`, a cada 5 minutos, e-mail depois de 2 falhas seguidas.

## Como a publicação funciona

1. O GitHub Actions faz o build da versão que passou no CI, empacota (`appfinanceiro-<commit>.tar.gz`) e manda por `scp` para `~/recebidos/` do `publicador`, junto com o `publicar-no-servidor.sh`.
2. O script descompacta em `versoes/<commit>`, roda `pnpm install --prod --frozen-lockfile`, troca o link `atual` e reinicia o serviço.
3. Chama o `GET /api/v1/saude` a cada 2 segundos, por até 60 segundos.
4. Se não responder, volta o `atual` para a versão anterior, reinicia, apaga a versão quebrada e o job fica vermelho. Se responder, apaga as versões além das 5 últimas.

A volta troca só o código. Se a versão nova já migrou o banco, a anterior roda sobre o banco migrado: por isso toda migração precisa funcionar também com a versão anterior (`docs/processo.md`, bloco 4). A cópia `antes-de-migrar-*.db` fica em `backups/`, ao lado do banco, para uma volta na mão.

Voltar na mão para uma versão anterior:

```bash
ls -lt /opt/appfinanceiro/versoes
sudo -u publicador ln -sfn /opt/appfinanceiro/versoes/<versao> /opt/appfinanceiro/atual
sudo systemctl restart appfinanceiro
```

> A volta automática troca só o código. Se a versão nova já tinha migrado o banco, o backup antes da migração fica em `/opt/appfinanceiro/backups` (`docs/seguranca-e-operacao.md`).

## Servidor do amigo (pronto, mas desligado)

A tag da Review (`v0.N.0`) publica no servidor do amigo pelo mesmo workflow, quando:

1. o amigo fizer os passos 1 a 4 na máquina dele;
2. os *Secrets* `SSH_CHAVE_DEPLOY_AMIGO`, `SSH_HOST_AMIGO` e `SSH_USUARIO_AMIGO` existirem;
3. a variável `PUBLICAR_NO_AMIGO` for `true` (**Settings → Secrets and variables → Actions → Variables**).

Sem a variável, a tag não publica nada.

## Olhar o servidor

```bash
systemctl status appfinanceiro             # está rodando?
journalctl -u appfinanceiro -n 100         # o log do app
journalctl -u caddy -n 50                  # o log do HTTPS
readlink /opt/appfinanceiro/atual          # qual versão está no ar
```
