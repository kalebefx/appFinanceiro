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
├── backups/          a cópia do dia, só até subir para o Drive, e as de antes de migrar (dono appfinanceiro, 700)
├── .config/rclone/   a configuração do rclone, com o acesso ao Drive (dono appfinanceiro, 700)
└── .cache/rclone/    o cache do rclone (dono appfinanceiro, 700)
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

O `instalar.sh` já deixou `PORTA`, `CAMINHO_BANCO` e `PASTA_BACKUPS` preenchidos. As chaves (por enquanto as do backup, `RCLONE_DESTINO` e `RCLONE_CONFIG_BACKUP_PASSWORD`, que saem do passo 8) vêm do Bitwarden:

```bash
sudo -u appfinanceiro nano /opt/appfinanceiro/.env
```

Depois de salvar, guardar uma cópia do `.env` inteiro no Bitwarden.

> Sem as chaves do backup, o servidor não sobe e o log diz qual falta. Numa máquina nova, faça o passo 8 antes da primeira publicação.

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
| `SSH_IDENTIDADE` | a identidade da máquina, para a publicação nunca entregar o app a um servidor falso (comando abaixo) |

A identidade sai da própria máquina. Rode nela e copie a linha inteira, trocando `<SSH_HOST>` pelo mesmo valor do *Secret*:

```bash
echo "<SSH_HOST> $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
```

Depois, apague a chave privada do PC (ela fica no Bitwarden). Enquanto os quatro *Secrets* não existirem, o workflow **Publicar** termina verde, com o aviso "Publicação pulada", sem tentar nada.

## 6. Primeira publicação

Qualquer merge na `main` publica, depois do CI verde. Para publicar sem esperar um merge, rode de novo o último CI da `main` (**Actions → CI → Re-run all jobs**): o Publicar dispara depois dele.

Para conferir:

```bash
curl https://<seu-subdominio>.duckdns.org/api/v1/saude     # { "ok": true }
```

## 7. O login e o UptimeRobot

- O app não tem senha própria desde 22/12/2026: o login é só com o Google, e as chaves dele são o passo 9. **Sem elas, ninguém entra**, então faça o passo 9 antes de abrir o app pela primeira vez.
- Perdeu um celular? Em Ajustes › Conta, "Sair de todos os aparelhos". Sem nenhum aparelho aberto, no servidor:

  ```bash
  sudo systemctl stop appfinanceiro
  sudo -u appfinanceiro sqlite3 <o CAMINHO_BANCO do .env> "DELETE FROM sessao;"
  sudo systemctl start appfinanceiro
  ```

- No UptimeRobot: monitor HTTP(s) em `https://<seu-subdominio>.duckdns.org/api/v1/saude`, a cada 5 minutos, e-mail depois de 2 falhas seguidas.

## 8. Backup no Google Drive (rclone)

Todo dia, a partir das 3h de São Paulo, o servidor copia o banco, criptografa pelo rclone e manda para o Drive: 7 cópias diárias, 4 semanais (domingo) e 12 mensais (dia 1). Se a cópia falhar, ou a última tiver mais de 36 horas, o app avisa ao abrir (`docs/seguranca-e-operacao.md`, bloco 2).

São dois "remotos" no rclone: `drive`, que só enxerga os arquivos que o próprio rclone criou no Drive, e `backup`, que criptografa tudo o que passa por ele e grava numa pasta do `drive`. O app usa só o `backup`. A senha da criptografia fica no `.env` e no Bitwarden, nunca no arquivo do rclone.

Precisa do rclone também no **seu PC**, só para autorizar o Drive pelo navegador (o servidor não tem navegador): `winget install Rclone.Rclone`.

**8.1. O remoto `drive`.** Na máquina:

```bash
sudo -u appfinanceiro -H rclone config
```

- `n` (novo remoto), nome `drive`, tipo `drive`.
- `client_id` e `client_secret`: deixar em branco (Enter).
- `scope`: `drive.file` (o rclone só vê os arquivos que ele mesmo criou, e não o resto do seu Drive).
- `service_account_file`: em branco. "Edit advanced config?": `n`.
- "Use web browser to automatically authenticate?": `n`. Ele mostra um comando `rclone authorize "drive" "..."`: rode esse comando no **PC**, entre na conta do Google no navegador que abrir e cole no servidor o texto que o PC devolver.
- "Configure this as a Shared Drive?": `n`. Confirmar com `y`.

**8.2. O remoto `backup` (criptografia).** Ainda no `rclone config`:

- `n`, nome `backup` (tem que ser esse: é por ele que o rclone acha a senha no `.env`), tipo `crypt`.
- `remote`: `drive:appFinanceiro-backup`.
- `filename_encryption`: `standard`. `directory_name_encryption`: `true`.
- `password`: `g` (gerar), força `256`. Ele mostra a senha: **guarde no Bitwarden agora**, como "appFinanceiro: senha do backup". Responda `y` para usar.
- `password2` (o *salt*): `n`. Fica um segredo só, o que está no Bitwarden.
- "Edit advanced config?": `n`. Confirmar com `y` e sair com `q`.

**8.3. A senha sai do arquivo do rclone e vai para o `.env`.** O rclone gravou a senha (embaralhada, no formato dele) no arquivo de configuração. Veja a linha, copie o valor e apague a linha do arquivo:

```bash
sudo -u appfinanceiro -H grep '^password = ' /opt/appfinanceiro/.config/rclone/rclone.conf
sudo -u appfinanceiro -H sed -i '/^password = /d' /opt/appfinanceiro/.config/rclone/rclone.conf
sudo -u appfinanceiro nano /opt/appfinanceiro/.env
```

No `.env`:

```
RCLONE_DESTINO=backup:
RCLONE_CONFIG_BACKUP_PASSWORD=<o valor que estava depois de "password = ">
```

Guarde também o `.env` atualizado e o arquivo `/opt/appfinanceiro/.config/rclone/rclone.conf` no Bitwarden (o arquivo tem o acesso ao Drive; sem ele, numa máquina nova, é só refazer o 8.1). Depois: `sudo systemctl restart appfinanceiro`.

**8.4. Um backup à mão, para conferir.**

```bash
cd /opt/appfinanceiro/atual/apps/server
sudo -u appfinanceiro -H node dist/backup.js --env /opt/appfinanceiro/.env
```

Tem que aparecer "Cópia de DD/MM enviada para backup:diario/AAAA-MM-DD.db.". Se falhar, ele diz o motivo do rclone. Para conferir que a cópia abre (baixa, descriptografa e checa o arquivo, sem mexer no banco):

```bash
sudo -u appfinanceiro -H bash -c 'set -a; . /opt/appfinanceiro/.env; rclone lsf backup:diario; cd /opt/appfinanceiro/backups; rclone copyto "backup:diario/$(TZ=America/Sao_Paulo date +%F).db" conferir.db; sqlite3 conferir.db "PRAGMA integrity_check"; rm conferir.db'
```

Tem que mostrar o arquivo do dia e `ok`. No Drive, pelo navegador, a pasta `appFinanceiro-backup` mostra só nomes embaralhados: é a criptografia funcionando.

Essa conferência o servidor também faz sozinho, uma vez por semana, logo depois da cópia das 3h: baixa a cópia, roda o `integrity_check` e compara as linhas de cada tabela (`docs/seguranca-e-operacao.md`, bloco 2, item 6). Se falhar, o app avisa ao abrir e manda uma notificação.

> **Restaurar numa máquina nova** (o ensaio a cada 3 meses do bloco 2): `instalar.sh`, o `.env` e o `rclone.conf` do Bitwarden, e, com o serviço parado, apagar o `financeiro.db` e os `financeiro.db-wal` e `-shm` que houver em `dados/` e rodar `rclone copyto backup:diario/<dia>.db /opt/appfinanceiro/dados/financeiro.db` como o usuário `appfinanceiro` (com o `.env` carregado, como no comando acima).

## 9. Entrar com Google

O login é com a conta Google do dono, e o servidor aceita só o e-mail escrito no `.env`. Para isso, o Google precisa conhecer o app: é um cadastro grátis, sem cartão, feito uma vez. Cada pessoa da dupla faz o seu, com a própria conta.

**9.1. Criar o acesso.** No navegador, entre na conta Google **que vai usar para entrar no app** e abra <https://console.cloud.google.com/auth/overview/personal>. É a página do modo pessoal (*Personal mode*): só a conta que criou o acesso consegue entrar, e o Google não pede verificação do app.

1. Se for a primeira vez no Google Cloud, ele pede para escolher o país e aceitar os termos.
2. Projeto: deixe criar um novo.
3. Tipo de aplicativo (*Application type*): **Aplicativo da Web** (*Web application*).
4. **URIs de redirecionamento autorizados** (*Authorized redirect URIs*): ponha os dois endereços, exatamente assim, sem barra no fim. Troque só o subdomínio:

   | Onde | Endereço de retorno |
   | --- | --- |
   | No servidor | `https://<seu-subdominio>.duckdns.org/api/v1/sessao/google/retorno` |
   | No PC (`pnpm dev`) | `http://localhost:5173/api/v1/sessao/google/retorno` |

   Se aparecer "Origens JavaScript autorizadas" (*Authorized JavaScript origins*), deixe em branco: o app não usa.
5. Aceite os termos e continue. O Google mostra o **ID do cliente** e a **chave secreta** (*Client secret*). **Guarde os dois no Bitwarden agora:** a chave secreta não aparece de novo depois de fechar a janela.

> Se a página do modo pessoal não abrir: **Google Auth Platform → Get started**, público **Externo** (*External*), e depois **Clients → Create client → Web application**, com os mesmos endereços. O app só pede o e-mail, então não precisa de verificação nem de lista de usuários de teste. Quem barra as outras contas é o servidor.

**9.2. Pôr no `.env` do servidor.** As quatro juntas; com só uma parte, o servidor não sobe e diz qual falta:

```bash
sudo -u appfinanceiro nano /opt/appfinanceiro/.env
```

```
GOOGLE_CLIENT_ID=<o ID do cliente>
GOOGLE_CLIENT_SECRET=<a chave secreta>
GOOGLE_EMAIL_DONO=<o seu e-mail, igual ao que aparece na conta Google>
URL_DO_APP=https://<seu-subdominio>.duckdns.org
```

Depois: `sudo systemctl restart appfinanceiro` e guardar a cópia nova do `.env` no Bitwarden. No PC, as mesmas chaves vão no `.env` da raiz do repositório, com `URL_DO_APP=http://localhost:5173`.

- O e-mail precisa ter os mesmos pontos que o Google mostra (`nome.sobrenome@` e `nomesobrenome@` são diferentes para o app). Maiúscula não importa.
- Prefira um endereço `@gmail.com`: numa conta Google feita com e-mail de outro serviço, quem passar a ser dono daquele e-mail poderia criar uma conta igual.
- Ligue a verificação em duas etapas na conta Google: ela passa a ser a proteção do app.

**9.3. Conferir.** Abra `https://<seu-subdominio>.duckdns.org/api/v1/sessao/google` no navegador. Tem que aparecer a escolha de conta do Google e, depois dela, o app já aberto. No PC, abra por `http://localhost:5173`, e não pelo número do IP.

| O que aparece | O que fazer |
| --- | --- |
| Erro `redirect_uri_mismatch`, na página do Google | O endereço de retorno do 9.1 não está igual. Confira `https`, o subdomínio e a barra no fim. Uma mudança pode levar de 5 minutos a algumas horas para valer |
| Erro `client_user_mismatch`, na página do Google | A conta escolhida não é a que criou o acesso |
| Volta com `/?entrar=recusado` | O e-mail da conta não é o de `GOOGLE_EMAIL_DONO` |
| Volta com `/?entrar=desligado` | Faltam as chaves no `.env`, ou o servidor não foi reiniciado |
| Volta com `/?entrar=falhou` | `journalctl -u appfinanceiro -n 20` diz o tipo: `recusou (invalid_client)` é ID ou chave secreta errada; `fora`, o Google não respondeu; `state`, passou de 10 minutos ou voltou em outro navegador |

> **Acesso parado some.** O Google apaga um acesso que fica 6 meses sem uso e avisa por e-mail 30 dias antes. Como a sessão do app se renova sozinha, dá para passar meses sem usar o Google: se o aviso chegar, saia e entre de novo no app. Um acesso apagado pode ser recuperado por 30 dias.

## 10. Apagar todos os dados

Para sair do app de vez. **Não tem volta:** apaga as conexões na Pluggy, as cópias do Drive (sem passar pela lixeira), as cópias em `backups/` e o banco.

```bash
sudo systemctl stop appfinanceiro
cd /opt/appfinanceiro/atual/apps/server
sudo -u appfinanceiro -H node dist/apagar.js --env /opt/appfinanceiro/.env
```

Ele mostra o que vai ser apagado e espera você digitar `apagar`. Qualquer outra resposta, ou Ctrl+C na pergunta, não apaga nada. Com o servidor no ar, ele não começa.

Cada parte aparece como "Apagado" ou "NÃO apagado", com o motivo. Se a Pluggy ou o Drive falhar, o banco e as cópias em `backups/` ficam, porque os ids das conexões estão no banco: resolva o motivo e rode de novo. Se não der para resolver (as chaves da Pluggy não existem mais, por exemplo), apague a conexão no painel da Pluggy e, no servidor, o que está em `dados/` e `backups/`.

O que o comando não apaga, e onde tirar:

- **A autorização do banco:** em <https://meu.pluggy.ai>.
- **Cópias velhas na lixeira do Drive:** as que o app já tinha tirado pela regra das 7, 4 e 12 ficam lá por até 30 dias. Esvazie a lixeira se quiser antes.
- **As chaves:** o `.env` e o `rclone.conf` do servidor, e as cópias deles no Bitwarden.
- **O celular:** os últimos dados ficam guardados no app por até 7 dias. Desinstale o app ou limpe os dados dele.
- **Arquivos com outro nome** que você tenha posto em `dados/` ou `backups/`.

Depois de apagar, deixe o serviço parado (`sudo systemctl disable appfinanceiro`): se ele subir de novo, cria um banco vazio.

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
2. os *Secrets* `SSH_CHAVE_DEPLOY_AMIGO`, `SSH_HOST_AMIGO`, `SSH_USUARIO_AMIGO` e `SSH_IDENTIDADE_AMIGO` existirem;
3. a variável `PUBLICAR_NO_AMIGO` for `true` (**Settings → Secrets and variables → Actions → Variables**).

Sem a variável, a tag não publica nada.

## Olhar o servidor

```bash
systemctl status appfinanceiro             # está rodando?
journalctl -u appfinanceiro -n 100         # o log do app (o backup que falhou aparece aqui também)
journalctl -u caddy -n 50                  # o log do HTTPS
readlink /opt/appfinanceiro/atual          # qual versão está no ar
```
