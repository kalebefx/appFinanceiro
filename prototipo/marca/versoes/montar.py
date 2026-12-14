"""Monta as 3 versões do protótipo a partir de prototipo/index.html.

Uso: python prototipo/marca/versoes/montar.py
Gera v1-fita.html, v2-caderno.html e v3-contida.html nesta pasta.
O index.html não é alterado. Cores lisas, sem degradê.
"""
from pathlib import Path
import re
from urllib.parse import quote

AQUI = Path(__file__).resolve().parent
ORIGEM = AQUI.parent.parent / "index.html"


def troca(txt, velho, novo, n=1):
    achou = txt.count(velho)
    if achou != n:
        raise SystemExit(f"Esperava {n} ocorrência(s), achei {achou}: {velho[:70]!r}")
    return txt.replace(velho, novo)


# ---------- paletas (claro, escuro) ----------
# c60 fundo, c30 superfícies, c10 destaque, ink texto, accent-ink link, on-accent texto no botão,
# ok verde do "cabe", ok-fita verde da fita, warn apertado, bad tracinho
NOVAS = {
    "folha": (("#FFFFFF", "#E0EBDC", "#2E6B45", "#142019", "#2E6B45", "#FFFFFF", "#15803D", "#9BD3AE", "#A15C07", "#C62828"),
              ("#0D130F", "#18221B", "#7FCB98", "#E9F1EA", "#8FD6A6", "#0D130F", "#4CC38A", "#2F7A57", "#E0A64A", "#E5484D")),
    "tangerina": (("#FFFFFF", "#F4E6D6", "#C2410C", "#23180F", "#A8380A", "#FFFFFF", "#15803D", "#8FCDA4", "#8A6300", "#C62828"),
                  ("#15100C", "#251B14", "#FB8A4C", "#F5EDE6", "#FDA06B", "#15100C", "#4CC38A", "#2F7A57", "#E3BF5A", "#EF5350")),
    "girassol": (("#FFFFFF", "#F0EAD2", "#E8B10C", "#1C1A12", "#7A5900", "#1C1700", "#15803D", "#8FCDA4", "#B4530F", "#C62828"),
                 ("#12110B", "#211F15", "#F2C230", "#F4F1E4", "#F2C230", "#12110B", "#4CC38A", "#2F7A57", "#F08A4B", "#EF5350")),
    "uva": (("#FFFFFF", "#E8E4F4", "#5B3FB8", "#17142A", "#5B3FB8", "#FFFFFF", "#15803D", "#8FCDA4", "#A15C07", "#C62828"),
            ("#0F0D16", "#1C1828", "#A996F2", "#EEEBF8", "#B8A8F5", "#0F0D16", "#4CC38A", "#2F7A57", "#E0A64A", "#E5484D")),
    "tinta": (("#FFFFFF", "#E9E5DC", "#1F2421", "#1A1D1B", "#1F2421", "#F7F5F0", "#2F7D3A", "#A9D195", "#9A5B0A", "#C62828"),
              ("#111311", "#1D201D", "#E9E5DC", "#EDEBE5", "#E9E5DC", "#111311", "#8ACB72", "#3D6B3A", "#E0A64A", "#E5484D")),
    # Grafite: quase preto e azul, no espírito do AceleraPages (referência de 13/12/2026)
    "grafite": (("#FFFFFF", "#F1F2F5", "#1667D9", "#0E1014", "#1459C2", "#FFFFFF", "#15803D", "#8FCDA4", "#A15C07", "#C62828"),
                ("#141416", "#1E1E23", "#1D6AE5", "#F5F5F7", "#5C9DFF", "#FFFFFF", "#4CC38A", "#2F7A57", "#E0A64A", "#E5484D")),
}
NOMES = ["--c60", "--c30", "--c10", "--ink", "--accent-ink", "--on-accent", "--ok", "--ok-fita", "--warn", "--bad"]


def css_paleta(pid, claro, escuro):
    pares = ";".join(f"{n}:light-dark({a},{b})" for n, a, b in zip(NOMES, claro, escuro))
    return f":root[data-paleta={pid}]{{{pares}}}"


CSS_PALETAS = "\n".join(css_paleta(k, *v) for k, v in NOVAS.items())
# fundo branco no claro também nas paletas que vêm do index.html (pedido de Kalebe, 13/12/2026)
CSS_PALETAS += "\n:root,:root[data-paleta=caderno]{--c60:light-dark(#FFFFFF,#0D1119)}" \
    ":root[data-paleta=envelope]{--c60:light-dark(#FFFFFF,#0E1514)}" \
    ":root[data-paleta=argila]{--c60:light-dark(#FFFFFF,#181411)}"

PALETAS_JS = """const PALETAS=[
 {id:'caderno',l:'A',nome:'Caderno · azul',minha:true,claro:['#FFFFFF','#E3E9F4','#2B4FB8'],escuro:['#0D1119','#19212F','#8AA4F5'],txt:'A escolhida: fundo branco, azul-claro e cobalto. Calma e confiável. O risco: lembra app de banco.'},
 {id:'envelope',l:'B',nome:'Envelope · petróleo',claro:['#FFFFFF','#DCE9E5','#0F5E68'],escuro:['#0E1514','#1A2826','#5FC0C2'],txt:'Branco, verde-água e tinta petróleo. O mundo do caderninho e do envelope guardado.'},
 {id:'argila',l:'C',nome:'Argila · terracota',claro:['#FFFFFF','#E8DCCD','#B4532F'],escuro:['#181411','#27201B','#E38B62'],txt:'Branco, bege e terracota. A mais quente. O âmbar de "apertado" virou ocre para não brigar com a terracota.'},
 {id:'folha',l:'D',nome:'Folha · verde',claro:['#FFFFFF','#E0EBDC','#2E6B45'],escuro:['#0D130F','#18221B','#7FCB98'],txt:'Tudo verde-pinho. Combina com o "cabe", mas o verde dos desejos fica perto do verde do livre: a fita perde contraste.'},
 {id:'tangerina',l:'E',nome:'Tangerina · laranja',claro:['#FFFFFF','#F4E6D6','#C2410C'],escuro:['#15100C','#251B14','#FB8A4C'],txt:'Laranja queimado sobre branco. Animada e calorosa, nada de banco. O "apertado" virou ocre.'},
 {id:'girassol',l:'F',nome:'Girassol · amarelo',claro:['#FFFFFF','#F0EAD2','#E8B10C'],escuro:['#12110B','#211F15','#F2C230'],txt:'Amarelo com texto escuro nos botões. A mais alegre. O "apertado" virou laranja, porque âmbar e amarelo se confundem.'},
 {id:'uva',l:'G',nome:'Uva · roxo',claro:['#FFFFFF','#E8E4F4','#5B3FB8'],escuro:['#0F0D16','#1C1828','#A996F2'],txt:'Roxo médio. Moderna e diferente dos bancos grandes, mas perto do roxo do Nubank.'},
 {id:'tinta',l:'H',nome:'Tinta · preto e creme',claro:['#FFFFFF','#E9E5DC','#1F2421'],escuro:['#111311','#1D201D','#E9E5DC'],txt:'Fundo branco, superfícies creme e tinta preta, com o verde só no que cabe. O mundo do logo de pauzinhos.'},
 {id:'grafite',l:'I',nome:'Grafite · preto e azul',claro:['#FFFFFF','#F1F2F5','#1667D9'],escuro:['#141416','#1E1E23','#1D6AE5'],txt:'Quase preto no escuro, cinza bem claro nos cards e azul forte nos botões. Inspirada no AceleraPages. Cuidado: azul forte lembra banco.'}];"""

# ---------- logo (pauzinhos, o quinto é verde) ----------
def logo(px):
    t = "".join(
        f'<path d="M{x} 13 C{x+.4} 20 {x-.4} 27.6 {x+.2} 35.2" fill="none" stroke="var(--ink)" stroke-width="3.4" stroke-linecap="round"/>'
        for x in (13.2, 19.6, 26, 32.4))
    return (f'<svg width="{px}" height="{px}" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="11" fill="var(--card)"/>'
            f'<path d="M8.4 32.4 C18 27.2 28.8 21.6 40 16.2" fill="none" stroke="var(--ok-fita)" stroke-width="8"/>{t}</svg>')


VERSOES = [("v1-fita.html", "Versão 1 · Fita"), ("v2-caderno.html", "Versão 2 · Caderno"), ("v3-contida.html", "Versão 3 · Contida"),
           ("v4-painel.html", "Versão 4 · Painel"), ("v41-painel.html", "Versão 4.1 · Painel"), ("v42-painel.html", "Versão 4.2 · Painel")]

# ---------- mudanças comuns às 3 versões (da análise de 13/12/2026) ----------
CSS_COMUM = """
/* comum às 3 versões: fita no topo do chat, lista com o que precisa de você primeiro, conta como botão */
.fitaTopo{display:block;margin-top:10px}
.grupo.atencao{color:var(--ink);font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px}
.grupo.atencao::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--warn)}
.selo.neu{--s:var(--ink);font-weight:600}
summary{border:1px solid var(--line-2);border-radius:12px;padding:0 14px;justify-content:space-between;margin-top:6px}
summary::after{content:"›";font-size:20px;color:var(--muted);transition:transform .2s}
details[open] summary::after{transform:rotate(90deg)}
details{border-top:0}
.marca svg{color:inherit}
.versoes{display:flex;flex-wrap:wrap;gap:8px}
.versoes a{display:inline-flex;align-items:center;min-height:42px;padding:0 14px;border-radius:999px;border:1px solid var(--line-2);background:var(--card);color:var(--ink);font-size:15px;font-weight:500;text-decoration:none}
.versoes a[aria-current=page]{background:var(--accent);color:var(--on-accent);border-color:transparent}
"""

CSS_V = {
"v1-fita.html": """
/* Versão 1 · Fita: a fita da sobra é o desenho principal do app */
.fita{height:18px;border-radius:6px;gap:3px;background:transparent}
.fita i{border-radius:4px}
.fita .teto{width:4px;margin-left:-2px;border-radius:2px}
.sobra-linha .fita{height:12px;gap:2px}
.sobra-linha .fita i{border-radius:3px}
.leg{font-size:14px;color:var(--ink2);gap:6px 14px;margin-top:10px}
.leg i{width:12px;height:12px;border-radius:3px}
.bar{background:color-mix(in srgb,var(--ok-fita) 75%,var(--card))}
.col[aria-selected=true] .bar{background:var(--ok)}
.col .pts i{background:var(--accent)}
.grande{font-size:52px}
.foco .fita{height:22px;margin-top:6px}
.tile{border-top:4px solid var(--ok-fita)}
.tile:nth-child(2),.tile:nth-child(3){border-top-color:var(--fita-res)}
.tile:nth-child(4){border-top-color:var(--accent)}
""",
"v2-caderno.html": """
/* Versão 2 · Caderno: caneta e marca-texto. Papel liso, bordas finas, o que cabe vem grifado */
.card,.tile{background:var(--bg);border:1.5px solid var(--line-2);border-radius:10px;box-shadow:none}
.nav{background:var(--bg);-webkit-backdrop-filter:none;backdrop-filter:none;border:1.5px solid var(--line-2);box-shadow:none;border-radius:16px}
.nav .pilula{background:none;border-bottom:3px solid var(--ok-fita);border-radius:0}
.sobra-linha b,.grande,.tile b{position:relative;isolation:isolate;width:fit-content}
.sobra-linha b::after,.grande::after,.tile b::after{content:"";position:absolute;left:-5px;right:-5px;bottom:.06em;height:.5em;background:var(--ok-fita);z-index:-1;transform:rotate(-1.4deg);border-radius:2px}
.tile:nth-child(2) b::after,.tile:nth-child(3) b::after{background:none}
h1{position:relative;width:fit-content;padding-bottom:8px}
h1::after{content:"";position:absolute;left:-2px;right:-8px;bottom:-2px;height:10px;background:var(--accent);-webkit-mask:url("%(onda)s") no-repeat center/100%% 100%%;mask:url("%(onda)s") no-repeat center/100%% 100%%}
.rot,.passo,.dia{font-family:Caveat,cursive;font-size:22px;line-height:1.1;color:var(--accent-ink);font-weight:600}
.item .ico,.linha-m .ico{background:transparent;border:1.5px solid var(--line-2);border-radius:10px}
.item .ico.ent{border-color:var(--ok);background:transparent}
.item .ico.des{border-color:var(--accent);background:transparent}
.btn,.btn-p{border-radius:10px}
.selo{border-radius:4px}
.fita{height:12px;border-radius:2px;gap:3px;background:transparent}
.fita i{border-radius:2px}
.pauz{display:block;margin-top:8px}
#lista{background:var(--bg)!important;border:1.5px solid var(--line-2)!important;border-radius:10px!important}
""",
"v4-painel.html": """
/* Versão 4 · Painel: navegação e cartões com referência no AceleraPages. Cores lisas, sem degradê. */
:root{--sombra:0 1px 2px light-dark(rgba(16,24,40,.05),rgba(0,0,0,.3)),0 10px 28px -12px light-dark(rgba(16,24,40,.22),rgba(0,0,0,.75));--sombra2:0 2px 6px light-dark(rgba(16,24,40,.06),rgba(0,0,0,.35)),0 22px 44px -18px light-dark(rgba(16,24,40,.3),rgba(0,0,0,.8))}
.card,.tile{border:0;border-radius:24px;box-shadow:var(--sombra)}
#lista{box-shadow:var(--sombra)}
.btn,.btn-p{border-radius:999px}
.selo{border-radius:999px}
.etapa h1{font-size:44px;font-weight:800;letter-spacing:-.035em;line-height:1.05}
/* topo do chat: data, saudação grande e a fita */
.chat-top{padding-top:16px}
.hoje{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--muted);margin:0 0 6px}
.hoje i{width:8px;height:8px;border-radius:50%;background:var(--ok)}
.ola{font-size:26px;line-height:1.25;font-weight:500;letter-spacing:-.02em;color:var(--muted);margin:0}
.ola .etq{display:inline-block;transform:rotate(-2deg);padding:0 10px;border-radius:10px;background:var(--ok-fita);color:var(--ink);font-weight:800;white-space:nowrap}
.ola .etq.warn,.ola .etq.bad{background:var(--warn-bg)}
.ola .etq b{font-weight:800}
.chat-top .fitaTopo{width:100%;border:0;background:none;padding:0;margin-top:14px;display:flex;flex-direction:column;gap:6px;text-align:left;font:inherit}
.chat-top .fitaTopo .ver{align-self:flex-end;color:var(--accent-ink);font-weight:600;font-size:14px}
.chat-top .fita{height:12px;border-radius:999px}
/* barra de baixo no celular: pílula flutuante, só ícones; a aba ativa fica cheia na cor do texto */
.nav{left:22px;right:22px;border-radius:999px;background:var(--card);-webkit-backdrop-filter:none;backdrop-filter:none;border:0;box-shadow:var(--sombra2)}
.nav .pilula{border-radius:999px;background:var(--ink)}
.nav button{border-radius:999px}
.nav button[data-aba] span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.nav button[aria-selected=true]{color:var(--bg)}
.nav .v4-pc{display:none}
#trilho{display:none}
/* lançamentos: quadros de cor lisa, como os números do perfil do AceleraPages */
.tile:nth-child(1){background:var(--accent);color:var(--on-accent)}
.tile:nth-child(1) small{color:var(--on-accent)}
.tile:nth-child(3){background:var(--ok-fita);color:var(--ink)}
.tile:nth-child(3) small{color:var(--ink)}
.tile:nth-child(3) .medidor{background:color-mix(in srgb,var(--ink) 15%,transparent)}
.tile:nth-child(3) .medidor i{background:var(--ink)}
@media (min-width:900px){
 .nav{left:0;right:auto;width:264px;border-radius:0;background:var(--bg);box-shadow:none;border:0;padding:24px 18px}
 .nav::before{content:none}
 .nav button[data-aba]{border-radius:999px;min-height:46px;padding:0 18px;font-size:15px}
 .nav button[data-aba] span{position:static;width:auto;height:auto;overflow:visible;clip:auto}
 .nav .v4-pc{display:flex}
 .palco,.empurra{left:264px}
 .ola{font-size:40px;line-height:1.15}
 .v4-logo{align-items:center;gap:10px;font-size:20px;font-weight:800;letter-spacing:-.02em;color:var(--ink);padding:0 8px 22px}
 .nav .mesCard{margin-top:22px;flex-direction:column;align-items:stretch;gap:2px;background:var(--accent);color:var(--on-accent);border:0;border-radius:24px;padding:16px;text-align:left;font:inherit;box-shadow:var(--sombra)}
 .mesCard b{font-size:15px}
 .mesCard small{font-size:13px}
 .mesCard .pontos{display:flex;justify-content:space-between;margin-top:12px}
 .mesCard .pontos span{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11px;font-weight:600}
 .mesCard .pontos i{width:7px;height:7px;border-radius:50%;background:color-mix(in srgb,var(--on-accent) 35%,transparent)}
 .mesCard .pontos .pas i{background:color-mix(in srgb,var(--on-accent) 75%,transparent)}
 .mesCard .pontos .hoje i{background:var(--on-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--on-accent) 30%,transparent)}
 .v4-rodape{margin-top:auto;flex-direction:column;gap:6px}
 .nav .v4-tema{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 18px;border:0;background:none;color:var(--muted);font:inherit;font-size:15px;border-radius:999px}
 .nav .v4-tema:hover{color:var(--ink)}
 .v4-eu{display:flex;align-items:center;gap:12px;padding:6px 6px 6px 8px}
 .v4-eu .av{width:38px;height:38px;border-radius:50%;background:var(--ok-fita);color:var(--ink);display:grid;place-items:center;font-weight:800}
 .v4-eu>span:nth-child(2){flex:1;display:flex;flex-direction:column}
 .v4-eu small{color:var(--muted);font-size:13px}
 .nav .v4-eu button{border:0;background:none;color:var(--muted);width:44px;height:44px;border-radius:999px;display:grid;place-items:center}
}
/* trilho da direita, nas telas largas */
@media (min-width:1240px){
 #trilho{display:flex;flex-direction:column;gap:16px;position:absolute;top:0;right:0;bottom:0;width:344px;padding:24px 24px 24px 0;overflow-y:auto;z-index:3}
 .palco>.tela{right:344px}
 .tcard{background:var(--card);border-radius:24px;padding:18px 20px;box-shadow:var(--sombra);display:flex;flex-direction:column;gap:8px}
 .tcard>small{font-size:14px;color:var(--muted);font-weight:600}
 .tcard.sobra{background:var(--accent);color:var(--on-accent)}
 .tcard.sobra>small,.tcard.sobra .trot{color:var(--on-accent)}
 .tnum{font-size:44px;font-weight:800;letter-spacing:-.03em;line-height:1;margin:2px 0 0}
 .trot{font-size:14px;margin:0 0 6px}
 .tcard.sobra .fita{background:var(--bg);padding:3px;border-radius:999px;height:16px}
 .tcab{display:flex;justify-content:space-between;align-items:center}
 .tlin{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:15px}
 .tlin small{display:block;color:var(--muted);font-size:13px}
 .tdes{margin:0;font-size:16px}
 .tpill{align-self:flex-start;margin-top:6px;min-height:42px;padding:0 18px;border:0;border-radius:999px;background:var(--bg);color:var(--ink);font:inherit;font-weight:700;font-size:15px}
 .tpill.sec{background:var(--ink);color:var(--bg)}
}
""",
"v3-contida.html": """
/* Versão 3 · Contida: sem caixas, muito espaço, números grandes; o verde só aparece no que cabe */
.card,.tile{background:transparent;border:0;border-top:1px solid var(--line-2);border-radius:0;padding:16px 0}
.bento{gap:0 18px}
.tile{animation:none}
h1{font-size:34px;font-weight:700;letter-spacing:-.03em}
h2{font-size:13px;font-weight:700;color:var(--muted);letter-spacing:.02em;margin:28px 0 6px}
.grande{font-size:60px;font-weight:700;letter-spacing:-.04em}
.nav{background:var(--card);-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:none;border:1px solid var(--line)}
.item .ico,.linha-m .ico{background:transparent;color:var(--muted);width:28px}
.item .ico.ent{background:transparent}.item .ico.des{background:transparent}
.fita{height:6px;border-radius:3px}
.sobra-linha b{font-size:22px}
.foco-cab h2{font-size:22px;color:var(--ink);letter-spacing:-.01em}
#lista{background:transparent!important;border:0!important;padding:0!important}
.medidor{height:3px}
""",
}

# Versão 4.1: as cinco correções da análise crítica de 13/12/2026, por cima da 4
CSS_V["v41-painel.html"] = CSS_V["v4-painel.html"] + """
/* 4.1 · correção 1: a barra de baixo volta a ter o nome de cada aba */
.nav button[data-aba]{gap:2px;font-size:12px;font-weight:600}
.nav button[data-aba] span{position:static;width:auto;height:auto;overflow:visible;clip:auto;white-space:nowrap}
/* 4.1 · correção 2: a saudação encolhe quando a conversa rola */
.chat-top{transition:padding .25s var(--ease)}
.ola{transition:font-size .25s var(--ease)}
.chat-top.encolhe{padding-top:8px;padding-bottom:6px}
.chat-top.encolhe .hoje,.chat-top.encolhe .leg,.chat-top.encolhe .fitaTopo .ver,.chat-top.encolhe #olaFim{display:none}
.chat-top.encolhe .ola{font-size:16px;line-height:1.35}
.chat-top.encolhe .fitaTopo{margin-top:8px}
/* 4.1 · correção 3: a fita do topo tem legenda */
.chat-top .leg{margin-top:4px;font-size:13px}
.chat-top .fitaTopo .ver{margin-top:-2px}
/* 4.1 · correção 4: no escuro, borda fina nos cards além da sombra */
.card,.tile,.tcard,#lista,.nav .mesCard{border:1px solid light-dark(transparent,rgba(255,255,255,.1))}
/* coluna da direita: a legenda da fita no cartão azul */
.tcard.sobra .leg{color:var(--on-accent);margin-top:6px}
.tcard.sobra .leg i{box-shadow:0 0 0 1.5px var(--on-accent)}
@media (max-width:899px){.nav{border:1px solid light-dark(transparent,rgba(255,255,255,.1))}}
@media (min-width:900px){.chat-top.encolhe .ola{font-size:22px}}
"""

# correção 5: a coluna da direita mostra só o que a aba aberta não mostra
TRILHO_41 = r"""function trilho(){const t=$('#trilho');if(!t)return;const l=livre(HOJE);
 const urg=[...D.fixas.filter(f=>f.on&&!f.pago).map(f=>({n:f.n,s:'vence dia '+f.dia,v:f.v})),...D.conferir.map(c=>({n:c.n,s:'veio do banco · o que foi?',v:c.v}))];
 const prox=D.desejos.slice().sort((a,b)=>a.m-b.m)[0];
 const cSobra=`<div class="tcard sobra"><small>Sobra de janeiro</small><p class="tnum">${R(Math.abs(l))}</p><p class="trot">${l>=0?'livres depois das contas e dos desejos':'faltam neste mês'}</p>${fita(HOJE)}${legenda(HOJE)}<button type="button" class="tpill" data-a="aba" data-aba="ano">Ver o ano ›</button></div>`;
 const cUrg=`<div class="tcard"><div class="tcab"><b>Precisa de você</b><span class="selo warn">${urg.length}</span></div>${urg.slice(0,4).map(x=>`<div class="tlin"><span><b>${esc(x.n)}</b><small>${esc(x.s)}</small></span><span>${R(x.v)}</span></div>`).join('')}<button type="button" class="tpill sec" data-a="aba" data-aba="lanc">Ver lançamentos ›</button></div>`;
 const cMeses=`<div class="tcard"><small>Próximos meses</small>${[HOJE+1,HOJE+2,HOJE+3].map(m=>`<div class="tlin"><span><b>${M[m]}</b></span><span>${selo(m)} ${R(livre(m))}</span></div>`).join('')}<button type="button" class="tpill sec" data-a="aba" data-aba="ano">Ver o ano ›</button></div>`;
 const cDes=prox?`<div class="tcard"><small>Próximo desejo</small><p class="tdes"><b>${esc(prox.n)}</b> em ${min(M[prox.m])} · ${R(prox.v)}</p><span>${cabeEm(prox.m,prox.v,prox.p,prox.id)?'<span class="selo">cabe</span>':'<span class="selo bad">não cabe</span>'}</span></div>`:'';
 const por={chat:[cUrg,cMeses,cDes],ano:[cUrg],lanc:[cSobra,cDes],mais:[cSobra,cUrg]};
 t.innerHTML=(por[aba]||[cSobra,cUrg]).join('');
 const mc=$('#mesCard');if(mc)mc.innerHTML=cartaoMes()}"""

# correção 2: encolhe ao rolar (com folga, para não piscar)
JS_41 = r"""
{const ms=$('#msgs'),ct=$('#chatTop');ms.addEventListener('scroll',()=>{const y=ms.scrollTop,folga=ms.scrollHeight-ms.clientHeight;
 if(y>40)ct.classList.add('encolhe');else if(y<4&&folga>140)ct.classList.remove('encolhe')},{passive:true})}
"""

# Versão 4.2: os sete pontos da nota 8 da 4.1 (13/12/2026), por cima da 4.1
CSS_V["v42-painel.html"] = CSS_V["v41-painel.html"] + """
/* 4.2 · celular pequeno: cada aba ocupa a largura do próprio nome */
@media (max-width:899px){
 .nav{grid-template-columns:repeat(4,auto);justify-content:space-between;height:auto;min-height:var(--nav-h)}
 .nav button[data-aba]{padding:6px 12px;min-height:48px;min-width:48px}
}
@media (max-width:359px){.nav button[data-aba]{padding:6px 8px}.ola{font-size:22px}}
/* 4.2 · letra grande: o título quebra e o botão desce, sem cortar */
.cab{flex-wrap:wrap;row-gap:8px}
.cab h1{overflow-wrap:anywhere}
/* 4.2 · navegação: ir para outro mês de qualquer tela do chat */
.hoje{justify-content:flex-start}
.hoje .outroMes{margin-left:auto;min-height:44px;padding:0 4px 0 12px;border:0;background:none;color:var(--accent-ink);font:inherit;font-weight:600;cursor:pointer;border-radius:999px}
.hoje .outroMes:hover{text-decoration:underline}
.chat-top.encolhe .hoje{display:none}
.meses{display:flex;flex-direction:column;gap:2px;margin-top:8px}
.meses .linha-m{width:100%;min-height:48px}
.meses .linha-m[aria-current]{background:var(--raised);border-radius:12px}
.meses .linha-m .n{margin-left:8px;font-variant-numeric:tabular-nums}
/* 4.2 · cor: âmbar só para mês apertado; o que pede ação usa a cor do botão */
.selo.voce{--s:var(--accent-ink);--sbg:var(--accent-soft);--d:var(--accent)}
.grupo.atencao::before{background:var(--accent)}
/* 4.2 · marca: o pauzinho aparece no celular e no fim do Mais */
.marcaMini{display:inline-flex;line-height:0}
.hoje .marcaMini+i{display:none}
.assina{display:flex;align-items:center;gap:10px;margin:28px 0 8px;color:var(--muted);font-size:14px}
.assina b{color:var(--ink);font-weight:700}
@media (min-width:900px){.hoje .marcaMini{display:none}.hoje .marcaMini+i{display:block}}
"""

# 4.2: a coluna do PC não repete o Pix que já está na revisão do chat; âmbar sai do "precisa de você"
TRILHO_42 = TRILHO_41.replace(
    "...D.conferir.map(",
    "...D.conferir.filter(c=>!(aba==='chat'&&c.id===31&&$('#rev-joao'))).map(").replace('selo warn', 'selo voce')

# 4.2: a saudação só encolhe quando a PESSOA rola ou manda mensagem (não quando o app rola sozinho)
JS_42 = r"""
{const ms=$('#msgs'),ct=$('#chatTop');let mao=0;
 ['wheel','touchmove','pointerdown','keydown'].forEach(ev=>ms.addEventListener(ev,()=>{mao=Date.now()},{passive:true}));
 ms.addEventListener('scroll',()=>{if(Date.now()-mao>1500)return;const y=ms.scrollTop,folga=ms.scrollHeight-ms.clientHeight;
  if(y>40)ct.classList.add('encolhe');else if(y<4&&folga>140)ct.classList.remove('encolhe')},{passive:true});
 const ae=addEu;addEu=x=>{ct.classList.add('encolhe');ae(x)};
 A.outroMes=()=>abreFolha(`<h2>Ir para outro mês</h2><p class="sub">A sobra de cada mês, depois das contas e dos desejos.</p><div class="meses">${M.map((n,m)=>`<button type="button" class="linha-m" data-a="irMes" data-m="${m}"${m===HOJE?' aria-current="date"':''}><span class="t">${n}${m===HOJE?' · este mês':''}</span>${selo(m)}<span class="n">${livre(m)<0?'faltam ':''}${R(Math.abs(livre(m)))}</span></button>`).join('')}</div>`);
 A.irMes=el=>{fechaFolha();mesFoco=+el.dataset.m;irAba('ano')};
 const rm0=renderMais;renderMais=()=>{rm0();$('#mais-c').insertAdjacentHTML('beforeend',`<p class="assina">__LOGO__<span><b>appFinanceiro</b> · protótipo da V01</span></p>`)}}
"""

# ---------- 4.2, segunda rodada (14/12/2026): os nove pontos da análise de quem vê de fora ----------
CSS_V["v42-painel.html"] += """
/* identidade: três peças que valem em qualquer paleta. Pauzinhos contam o que está resolvido,
   a fita mostra o que sobra, a etiqueta marca a resposta */
button.etq{border:0;font:inherit;font-weight:800;color:var(--ink);line-height:inherit;cursor:pointer;vertical-align:baseline}
button.etq:hover{box-shadow:0 0 0 2px var(--ink)}
.etq.bad,.ola .etq.bad{background:var(--raised);color:var(--ink)}
.slogan{margin:18px 0 0;font-size:20px;line-height:1.4;font-weight:500;color:var(--muted)}
.slogan .etq{color:var(--ink);margin-right:4px}
.v4-logo span{display:flex;flex-direction:column;line-height:1.1}
.v4-logo small{font-size:13px;font-weight:600;color:var(--muted);letter-spacing:0}
.pensando::before{content:"";display:inline-block;width:26px;height:16px;margin-right:8px;vertical-align:-3px;background:var(--muted);
 -webkit-mask:url("__TALLY__") no-repeat center/contain;mask:url("__TALLY__") no-repeat center/contain;animation:conta 1.2s steps(5,end) infinite}
@keyframes conta{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@media (prefers-reduced-motion:reduce){.pensando::before{animation:none}}
.tile .pauz{margin-top:8px;display:block}
/* a linha do banco e o "de onde vem", embaixo da fita */
.fitaRodape{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 12px;margin-top:6px;font-size:14px}
.fitaRodape .link{min-height:44px;font-weight:600;color:var(--accent-ink)}
.bancoSt{display:inline-flex;align-items:center;gap:6px;color:var(--muted)}
.bancoSt i{width:8px;height:8px;border-radius:50%;background:var(--ok)}
.bancoSt.falhou{color:var(--ink);flex-wrap:wrap}
.bancoSt.falhou .link{min-height:44px}
.chat-top.encolhe .fitaRodape{display:none}
@media (min-width:900px){.hoje .outroMes{display:none}}
/* a folha do mês */
.folha .fita{flex:none;height:12px;border-radius:999px;margin:2px 0 8px}
.folha>*{flex-shrink:0}
.slogan .etq,.fm-num .etq{display:inline-block;transform:rotate(-2deg);padding:0 10px;border-radius:10px;background:var(--ok-fita);color:var(--ink);font-weight:800;white-space:nowrap}
.fm-num .etq.warn{background:var(--warn-bg)}
.fm-num .etq.bad{background:var(--raised)}
.fm-cab{display:flex;align-items:center;gap:8px}
.fm-cab h2{flex:1;margin:0;text-align:center;font-size:20px}
.fm-seta{width:44px;height:44px;border-radius:50%;border:0;background:var(--raised);color:var(--ink);font:inherit;font-size:22px;cursor:pointer}
.fm-seta:disabled{opacity:.35;cursor:default}
.fm-meses{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:2px;margin:12px 0 4px}
.fm-meses button{min-height:44px;border:0;background:none;border-radius:10px;color:var(--muted);font:inherit;font-size:13px;font-weight:700;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer;padding:0}
.fm-meses button i{width:6px;height:6px;border-radius:50%;background:var(--ok-fita)}
.fm-meses button.warn i{background:var(--warn)}
.fm-meses button.bad i{background:var(--ink)}
.fm-meses button[aria-selected=true]{background:var(--ink);color:var(--bg)}
.fm-num{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0 10px;font-size:28px}
.fm-num .selo{margin-left:0;font-size:14px}
.fm-h{margin:18px 0 6px;font-size:16px}
.fm-lista .linha-m{width:100%;min-height:52px;text-align:left}
.fm-lista .linha-m .t{display:flex;flex-direction:column}
.fm-lista .linha-m .t small{font-size:13px;color:var(--muted);font-weight:500}
.fm-lista .linha-m .n{margin-left:auto;font-variant-numeric:tabular-nums;font-weight:700;color:var(--ink)}
.fm-lista .sp{width:16px;flex:none}
.fm-lista .fm-tot{border-top:1px solid var(--line-2)}
.fm-lista .fm-tot .t{font-weight:800}
.fm-sai{margin:10px 0 0}
.fm-ir{width:100%;margin-top:14px}
/* a coluna do PC: meses que abrem a folha */
button.tlin{width:100%;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;min-height:44px}
button.tlin:hover b{text-decoration:underline}
/* os quatro blocos de Lançamentos: todos iguais, e cada um leva ao cadastro dele */
.bento .tile:nth-child(n){background:var(--card);color:var(--ink)}
.bento .tile small{color:var(--muted)}
.bento .tile .medidor{display:block;background:color-mix(in srgb,var(--ink) 12%,transparent)}
.bento .tile .medidor i{background:var(--accent)}
button.tile{font:inherit;text-align:left;cursor:pointer;position:relative;width:100%}
button.tile::after{content:"›";position:absolute;top:12px;right:16px;color:var(--muted);font-size:20px;line-height:1}
button.tile:hover{box-shadow:var(--sombra2)}
/* vermelho só no tracinho da fita */
.selo.bad{--d:var(--ink)}
.erro{color:var(--ink);font-weight:600}
.col.alvo-bad{background:color-mix(in srgb,var(--ink) 8%,transparent)}
/* nenhuma letra abaixo de 12 px */
.mini span,.barra6 em{font-size:12px}
@media (min-width:900px){.nav .mesCard .pontos span{font-size:12px}}
/* rodada final · 7: a resposta é sublinhada pelo risco verde do logo (o quinto pauzinho), e não por uma etiqueta inclinada */
.ola .etq,.slogan .etq,.fm-num .etq,button.etq{display:inline-block;transform:none;padding:0 2px;border-radius:0;background:none!important;color:var(--ink);font-weight:800;position:relative;isolation:isolate;white-space:nowrap}
.etq::after{content:"";position:absolute;left:-4px;right:-4px;bottom:-.04em;height:.42em;z-index:-1;background:var(--ok-fita);
 -webkit-mask:url("__RISCO__") no-repeat center/100% 100%;mask:url("__RISCO__") no-repeat center/100% 100%;transition:height .2s var(--ease)}
.etq.warn::after{background:var(--warn)}
.etq.bad::after{background:var(--ink2)}
button.etq:hover{box-shadow:none}
button.etq:hover::after{height:.6em}
/* 4: azul só para ação e seleção. Desejos na fita e nas barras passam para a cor do texto */
.fita .des,.col .pts i,.medidor i,.bento .tile .medidor i{background:var(--ink)}
/* 6: três formas só. Selo = estado; pílula de contorno = ação secundária; botão cheio = ação principal */
.tpill{background:transparent!important;color:var(--ink)!important;border:1px solid var(--line-2)!important;box-shadow:none!important}
.tcard.sobra .tpill{color:var(--on-accent)!important;border-color:color-mix(in srgb,var(--on-accent) 60%,transparent)!important}
/* 3: meses em duas linhas de seis, com 44 px de toque */
.fm-meses{grid-template-columns:repeat(6,minmax(0,1fr));gap:4px}
/* 1 e 8: a falha do banco fica visível mesmo com o topo encolhido, numa linha só */
.chat-top.encolhe.bancoFalhou .fitaRodape{display:flex;margin-top:4px}
.chat-top.encolhe .fitaRodape>.link{display:none}
.bancoSt.falhou{flex-wrap:nowrap;gap:6px}
.bancoSt.falhou .link{padding:0 2px;white-space:nowrap}
"""

TALLY = "data:image/svg+xml," + quote(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 24">'
    + "".join(f'<path d="M{x} 3 L{x} 21" stroke="black" stroke-width="3" stroke-linecap="round"/>' for x in (5, 12, 19, 26))
    + '<path d="M1 18 L35 6" stroke="black" stroke-width="3" stroke-linecap="round"/></svg>')

RISCO = "data:image/svg+xml," + quote(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 24" preserveAspectRatio="none">'
    '<path d="M6 18 C50 15 120 10 194 6" fill="none" stroke="black" stroke-width="12" stroke-linecap="round"/></svg>')

NOVO_42 = r"""function renderTopo(){const t=$('#chatTop');if(!t.querySelector('.ola'))t.innerHTML=`<p class="hoje"><span class="marcaMini">__MINI__</span><i></i>Terça, 12 de janeiro<button type="button" class="outroMes" data-a="fm">Outro mês ›</button></p><h1 class="ola">Oi, Kalebe. Em janeiro <button type="button" class="etq" id="olaChip" data-a="fm"><span id="olaVerbo">sobram</span> <b id="slv" data-v="0">R$ 0</b></button><span id="olaFim"> livres.</span></h1><button type="button" class="fitaTopo" data-a="fm" aria-label="De onde vem a sobra de janeiro"><span id="fitaTopo"></span></button><div class="fitaRodape"><span class="bancoSt" id="bancoSt"></span><button type="button" class="link" data-a="fm">De onde vem ›</button></div>`;const l=livre(HOJE);$('#olaChip').className='etq '+status(HOJE);$('#olaVerbo').textContent=l<0?'faltam':'sobram';$('#olaFim').textContent=l<0?'. Toque no número para ver de onde vem.':' livres. O que vai ser hoje?';conta($('#slv'),Math.abs(l));$('#fitaTopo').innerHTML=fita(HOJE)+legenda(HOJE);bancoSt();trilho()}"""

JS_42B = r"""
/* ---------- 4.2: de onde vem o número, outro mês, banco, voltar do celular ---------- */
let banco={ok:true,h:'06:02'};
function bancoSt(){const e=$('#bancoSt');if(!e)return;e.className='bancoSt'+(banco.ok?'':' falhou');$('#chatTop').classList.toggle('bancoFalhou',!banco.ok);
 e.innerHTML=banco.ok?`<i></i>Banco atualizado ${banco.h==='agora'?'agora':'às '+banco.h}`:`${sv(I.duv,16)}<b>Banco não atualizou</b><button type="button" class="link" data-a="tentaBanco">Tentar de novo</button>`}
function linhasMes(m){const L=[],add=(t,v,p,sub,sempre)=>{if(Math.round(v)||sempre)L.push({t,v,p,sub:Math.round(v)?sub:'nada neste mês'})};
 add('Entra',entra(m),'entradas',m===HOJE&&!D.freelaOk?'salário · o freela só conta quando cair':'salário');
 add('Contas fixas',-fixasMes(),'fixas',D.fixas.filter(f=>f.on).length+' contas');
 add('Dia a dia',-D.diaADia,'diaadia','mercado, transporte, lanche');
 add('Parcelados',-soma(D.parcelas.filter(p=>noMes(p,m)),p=>p.v),'parcelados','',1);
 add('Dívidas',-soma(D.dividas.filter(p=>noMes(p,m)),p=>p.v),'dividas','',1);
 add('Contas futuras',-soma(D.unicas.filter(u=>u.m===m),u=>u.v),'futuras','',1);
 add(guard(m)>=0?'Guardado de outro mês':'Guardado para outro mês',guard(m),null);
 if(m===HOJE)add('Passou do dia a dia',-Math.max(0,gastoDia()-D.diaADia),null);
 add('Desejos',-soma(desejosDo(m),x=>x.v),'@ano',desejosDo(m).map(x=>x.d.n).join(', '));
 return L}
function folhaMes(m,focoSel){m=Math.max(0,Math.min(11,m));const l=livre(m),sd=saida(m);
 const lin=x=>{const tx=`<span class="t">${x.t}${x.sub?`<small>${esc(x.sub)}</small>`:''}</span>`,v=`<span class="n">${Math.round(x.v)?(x.v>0?'+ ':'− ')+R(Math.abs(x.v)):R(0)}</span>`;
  return x.p?`<button type="button" class="linha-m" data-a="fmIr" data-p="${x.p}">${tx}${v}${sv(I.seta,16)}</button>`:`<div class="linha-m">${tx}${v}<span class="sp"></span></div>`};
 abreFolha(`<div class="fm-cab"><button type="button" class="fm-seta" data-a="fm" data-m="${m-1}" aria-label="Mês anterior"${m<=0?' disabled':''}>‹</button><h2 tabindex="-1">${M[m]}${m===HOJE?' · este mês':''}</h2><button type="button" class="fm-seta" data-a="fm" data-m="${m+1}" aria-label="Próximo mês"${m>=11?' disabled':''}>›</button></div>
 <div class="fm-meses" aria-label="Meses">${AB.map((a,k)=>`<button type="button" data-a="fm" data-m="${k}" class="${status(k)}" aria-label="${M[k]}, ${SELO[status(k)]}" aria-pressed="${k===m}"><span aria-hidden="true">${M[k].slice(0,3)}</span><i></i></button>`).join('')}</div>
 <p class="fm-num"><span class="etq ${status(m)}">${l<0?'faltam':'sobram'} <b>${R(Math.abs(l))}</b></span>${selo(m)}</p>
 ${fita(m)}${legenda(m)}
 <h3 class="fm-h">De onde vem</h3>
 <div class="card menu fm-lista">${linhasMes(m).map(lin).join('')}<div class="linha-m fm-tot"><span class="t">${l<0?'Falta':'Livre'}</span><span class="n">${R(Math.abs(l))}</span><span class="sp"></span></div></div>
 ${sd?`<p class="fraco fm-sai">Tem saída: ${esc(sd.txt)}.</p>`:''}
 <button type="button" class="resp fm-ir" data-a="fmAno" data-m="${m}">Abrir ${min(M[m])} no Seu ano</button>`);
 setTimeout(()=>{const a=(focoSel&&folha.querySelector(focoSel+':not([disabled])'))||folha.querySelector('.fm-cab h2');a&&a.focus({preventScroll:true})},120)}
{const af=abreFolha,ff=fechaFolha,ap=abrePush,fp=fechaPush,ir0=irAba;let hp=false,quieto=false;
 const st=()=>history.state||{},
  hPush=s=>{if(hp||quieto)return;try{history.pushState(s,'','#'+s.aba)}catch(e){}},
  hRepl=s=>{try{history.replaceState(s,'','#'+s.aba)}catch(e){}},
  aberta=()=>folha.classList.contains('on'),empurrada=()=>$('#empurra').classList.contains('on');
 let gatilho=null;
 abreFolha=h=>{const ja=aberta();if(!ja){const a=document.activeElement;gatilho=a&&a!==document.body&&!folha.contains(a)?a:null}af(h);if(!ja)hPush({aba,folha:1});
  setTimeout(()=>{if(aberta()&&!folha.contains(document.activeElement)){const x=folha.querySelector('h2,h3');if(x){x.setAttribute('tabindex','-1');x.focus({preventScroll:true})}}},160)};
 fechaFolha=()=>{const on=aberta();ff();if(on&&gatilho&&document.contains(gatilho)&&!quieto){try{gatilho.focus({preventScroll:true})}catch(e){}}if(on)gatilho=null;if(on&&!hp&&!quieto&&st().folha)try{history.back()}catch(e){}};
 abrePush=(k,re)=>{ap(k,re);if(!re)hPush({aba,push:k})};
 fechaPush=r=>{const on=empurrada();fp(r);if(on&&!hp&&!quieto&&st().push)try{history.back()}catch(e){}};
 irAba=(n,f)=>{const s=st();quieto=true;try{ir0(n,f)}finally{quieto=false}if(hp)return;if(s.folha||s.push)hRepl({aba:n});else if(s.aba!==n)hPush({aba:n})};
 addEventListener('popstate',e=>{const s=e.state||{aba:'chat'};hp=true;try{if(!s.folha&&aberta())fechaFolha();if(!s.push&&empurrada())fechaPush();if(s.aba&&s.aba!==aba)irAba(s.aba)}finally{hp=false}});
 hRepl({aba});
 A.fm=el=>{const m=el&&el.dataset.m!=null?+el.dataset.m:HOJE,dentro=el&&folha.contains(el);
  folhaMes(m,dentro?(el.classList.contains('fm-seta')?`.fm-seta[aria-label="${el.getAttribute('aria-label')}"]`:`.fm-meses [data-m="${m}"]`):null)};
 CADS.diaadia={t:'Dia a dia',ico:I.sacola,itens:()=>D.gastos.map(g=>({n:g.n,s:`${g.cat} · ${g.pag} · dia ${g.dia}`,v:g.v}))};
 {const c0=A.cad,a0=A.addCad;A.cad=el=>{if(el.dataset.k==='diaadia'){const g=D.gastos[+el.dataset.i];if(g)folhaLanc('g'+g.id);return}c0(el)};A.addCad=el=>el.dataset.k==='diaadia'?folhaNovo():a0(el)}
 A.fmAno=el=>{mesFoco=+el.dataset.m;irAba('ano')};
 A.fmIr=el=>{const p=el.dataset.p;if(p==='@ano'){irAba('ano');return}const vinha=aberta();quieto=true;try{fechaFolha();ap(p)}finally{quieto=false}(vinha?hRepl:hPush)({aba,push:p})};
 A.tentaBanco=el=>{el.textContent='Tentando…';setTimeout(()=>{banco={ok:true,h:'agora'};bancoSt();aviso('Banco atualizado')},semMov()?0:900)};
 A.simFalha=()=>{banco.ok=!banco.ok;bancoSt();aviso(banco.ok?'O banco voltou a atualizar':'Simulando: o banco não atualizou hoje')};
 setTimeout(()=>{const h=location.hash.slice(1);if(P.fase==='app'&&ABAS.includes(h)&&h!==aba)irAba(h)},60)}
"""

BENTO_42 = r"""$('#bento').innerHTML=`<button type="button" class="tile" data-a="fmIr" data-p="entradas"><small>Entra</small><b class="num" data-v="0" id="b1">R$ 0</b><small>${D.freelaOk?'Salário e freela recebidos':'Salário caiu · + R$\u00A0400 incerto'}</small></button>
  <button type="button" class="tile" data-a="fmIr" data-p="fixas"><small>Contas fixas</small><b data-v="0" id="b2">R$ 0</b><small>${pagas} de ${nF} pagas</small>${pauz(pagas,nF)}</button>
  <button type="button" class="tile" data-a="fmIr" data-p="diaadia"><small>Dia a dia</small><b data-v="0" id="b3">R$ 0</b><small>de ${R(D.diaADia)}</small><span class="medidor"><i style="width:${Math.min(100,gd/D.diaADia*100)}%"></i></span></button>
  <button type="button" class="tile" data-a="fmIr" data-p="receber"><small>Te devem</small><b data-v="0" id="b4">R$ 0</b><small>${D.receber.some(r=>!r.ok)?'Ana, ingresso do show':'Nada pendente'}</small></button>`;"""

TRILHO_42 = TRILHO_42.replace(
    '<button type="button" class="tpill" data-a="aba" data-aba="ano">Ver o ano ›</button>',
    '<button type="button" class="tpill" data-a="fm">De onde vem ›</button>').replace(
    "map(m=>`<div class=\"tlin\"><span><b>${M[m]}</b></span><span>${selo(m)} ${R(livre(m))}</span></div>`).join('')}<button type=\"button\" class=\"tpill sec\" data-a=\"aba\" data-aba=\"ano\">Ver o ano ›</button>",
    "map(m=>`<button type=\"button\" class=\"tlin\" data-a=\"fm\" data-m=\"${m}\"><span><b>${M[m]}</b></span><span>${selo(m)} ${R(livre(m))}</span></button>`).join('')}")
assert 'data-a="fm" data-m' in TRILHO_42 and 'De onde vem' in TRILHO_42

ONDA = "data:image/svg+xml," + quote(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 10" preserveAspectRatio="none">'
    '<path d="M2 7 C40 3 80 8 120 5 S178 3 198 6" fill="none" stroke="black" stroke-width="3" stroke-linecap="round"/></svg>')

# pauzinhos de contas pagas (só na versão 2)
PAUZ_JS = r"""function pauz(feitas,total){let s='',x=2;for(let i=0;i<total;i++){const g=i%5,c=i<feitas?'var(--ink)':'var(--line-2)';
 if(g===4){s+=`<path d="M${x-22} 18 L${x+1} 4" stroke="${i<feitas?'var(--ok)':'var(--line-2)'}" stroke-width="3" stroke-linecap="round"/>`;x+=10}
 else{s+=`<path d="M${x} 3 L${x+.6} 19" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`;x+=6}}
 return `<svg class="pauz" width="${x+4}" height="22" viewBox="0 0 ${x+4} 22" aria-hidden="true">${s}</svg>`}
"""

JS_V4 = r"""
/* ---------- versão 4: navegação e trilho no jeito do AceleraPages ---------- */
const escuroAgora=()=>P.tema==='escuro'||(P.tema==='sistema'&&matchMedia('(prefers-color-scheme: dark)').matches);
function textoTema(){const e=$('#temaTxt');if(e)e.textContent=escuroAgora()?'Tema claro':'Tema escuro'}
function cartaoMes(){const ap=M.findIndex((_,m)=>m>HOJE&&status(m)!=='ok');
 return `<b>Janeiro de 2027</b><small>24 dias até o salário${ap>0?` · ${min(M[ap])} aperta`:''}</small><span class="pontos">${AB.map((a,m)=>`<span class="${m<HOJE?'pas':m===HOJE?'hoje':''}"><i></i>${a}</span>`).join('')}</span>`}
function trilho(){const t=$('#trilho');if(!t)return;const l=livre(HOJE);
 const urg=[...D.fixas.filter(f=>f.on&&!f.pago).map(f=>({n:f.n,s:'vence dia '+f.dia,v:f.v})),...D.conferir.map(c=>({n:c.n,s:'veio do banco · o que foi?',v:c.v}))];
 const prox=D.desejos.slice().sort((a,b)=>a.m-b.m)[0];
 t.innerHTML=`<div class="tcard sobra"><small>Sobra de janeiro</small><p class="tnum">${R(Math.abs(l))}</p><p class="trot">${l>=0?'livres depois das contas e dos desejos':'faltam neste mês'}</p>${fita(HOJE)}<button type="button" class="tpill" data-a="aba" data-aba="ano">Ver o ano ›</button></div>
 <div class="tcard"><div class="tcab"><b>Precisa de você</b><span class="selo warn">${urg.length}</span></div>${urg.slice(0,4).map(x=>`<div class="tlin"><span><b>${esc(x.n)}</b><small>${esc(x.s)}</small></span><span>${R(x.v)}</span></div>`).join('')}<button type="button" class="tpill sec" data-a="aba" data-aba="lanc">Ver lançamentos ›</button></div>
 ${prox?`<div class="tcard"><small>Próximo desejo</small><p class="tdes"><b>${esc(prox.n)}</b> em ${min(M[prox.m])} · ${R(prox.v)}</p><span>${cabeEm(prox.m,prox.v,prox.p,prox.id)?'<span class="selo">cabe</span>':'<span class="selo bad">não cabe</span>'}</span></div>`:''}`;
 const mc=$('#mesCard');if(mc)mc.innerHTML=cartaoMes()}
{const nav=$('#nav');
 nav.insertAdjacentHTML('afterbegin',`<div class="v4-logo v4-pc">__LOGO__appFinanceiro</div>`);
 nav.insertAdjacentHTML('beforeend',`<button type="button" class="mesCard v4-pc" id="mesCard" data-a="irAno"></button>
 <div class="v4-rodape v4-pc"><button type="button" class="v4-tema" data-a="temaV4">${sv(I.lua,18)}<span id="temaTxt">Tema claro</span></button>
 <div class="v4-eu"><span class="av" aria-hidden="true">K</span><span><b>Kalebe</b><small>seu servidor</small></span><button type="button" data-a="sair" aria-label="Sair">${sv(I.sair,18)}</button></div></div>`);
 $('#palco').insertAdjacentHTML('beforeend','<aside id="trilho" aria-label="Resumo do mês"></aside>');
 A.irAno=()=>irAba('ano');A.temaV4=()=>{P.tema=escuroAgora()?'claro':'escuro';salvarP();aplicaVisual();textoTema();$$('[data-a="tema"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.t===P.tema)))};
 const t0=A.tema;A.tema=el=>{t0(el);textoTema()};textoTema()}
"""

LISTA_NOVA = r"""function listaLanc(){let L=linhasLanc().filter(x=>filtro==='tudo'||x.k===filtro);if(busca)L=L.filter(x=>min(x.n+' '+x.s).includes(busca));
 L.sort((a,b)=>b.dia-a.dia);
 const urg=(filtro==='tudo'&&!busca)?L.filter(x=>x.k==='conferir'||/a pagar/.test(x.sel||'')):[];
 const resto=L.filter(x=>!urg.includes(x)),dias=[...new Set(resto.map(x=>x.dia))];
 const linha=x=>`<button type="button" class="item" data-a="lanc" data-ref="${x.ref}" style="animation:sobe .35s var(--ease) both"><span class="ico ${x.cls||''}">${sv(x.ico,20)}</span><span class="txt"><b>${esc(x.n)}</b><small>${esc(x.s)}</small></span><span class="val"><b class="${x.v>0?'pos':''}">${x.v>0?'+ ':''}${R(Math.abs(x.v))}</b>${x.sel||''}</span></button>`;
 $('#lista').innerHTML=L.length?(urg.length?`<div class="grupo atencao">Precisa de você · ${urg.length}</div>`+urg.map(linha).join(''):'')+dias.map(d=>`<div class="grupo">${d===12?'Hoje, ':d>12?'Previsto · ':''}${d} de janeiro</div>`+resto.filter(x=>x.dia===d).map(linha).join('')).join(''):`<p class="fraco" style="padding:16px 6px">${filtro==='conferir'?'Nada para conferir. Tudo em dia.':'Nada encontrado.'}</p>`}"""


def montar(arquivo, rotulo):
    t = ORIGEM.read_text(encoding="utf-8")
    t = troca(t, "<title>Protótipo do app V01</title>", f"<title>Protótipo · {rotulo}</title>")
    fontes = "family=Figtree:wght@400;500;600;700"
    if arquivo == "v2-caderno.html":
        fontes += "&family=Caveat:wght@600"
    t = troca(t, "family=Figtree:wght@400;500;600;700&display=swap", fontes + "&display=swap")
    css = CSS_PALETAS + CSS_COMUM + (CSS_V[arquivo] % {"onda": ONDA} if "%(onda)s" in CSS_V[arquivo] else CSS_V[arquivo])
    t = troca(t, "</style>\n\n<div class=\"app", css + "</style>\n\n<div class=\"app")
    # faixa e versão
    t = troca(t, "<span>Protótipo · dados de exemplo</span>", f"<span>{rotulo} · dados de exemplo</span>")
    t = troca(t, "'v01-proto'", "'v01-proto-" + arquivo.split('-')[0] + "'", n=2)
    # logo no Entrar
    ini = t.index('<div class="marca"><svg')
    fim = t.index("</svg>appFinanceiro</div>", ini)
    t = t[:ini] + '<div class="marca">' + logo(34) + "appFinanceiro</div>" + t[fim + len("</svg>appFinanceiro</div>"):]
    # paletas
    ini = t.index("const PALETAS=[")
    fim = t.index("}];", ini) + 3
    t = t[:ini] + PALETAS_JS + t[fim:]
    # fita no topo do chat
    t = troca(t, '<span class="ver">ver o ano ›</span></span></button>',
              '<span class="ver">ver o ano ›</span></span><span class="fitaTopo" id="fitaTopo"></span></button>')
    t = troca(t, "function renderTopo(){conta($('#slv'),livre(HOJE))}",
              "function renderTopo(){conta($('#slv'),livre(HOJE));const ft=$('#fitaTopo');if(ft)ft.innerHTML=fita(HOJE)}")
    # lista: o que precisa de você primeiro
    ini = t.index("function listaLanc(){")
    fim = t.index("\n\n/* ---------- mais", ini)
    t = t[:ini] + LISTA_NOVA + t[fim:]
    # trocar de versão na folha da paleta
    links = "".join(f'<a href="{a}"{" aria-current=page" if a == arquivo else ""}>{r}</a>' for a, r in VERSOES)
    t = troca(t, '<p style="font-weight:600;margin-top:4px">Ir para a tela</p>',
              f'<p style="font-weight:600;margin-top:4px">Versão</p><div class="versoes">{links}</div><p style="font-weight:600;margin-top:4px">Ir para a tela</p>')
    if arquivo == "v2-caderno.html":
        t = troca(t, "function renderLanc(){", PAUZ_JS + "function renderLanc(){")
        t = troca(t, '<small>${pagas} de ${nF} pagas</small><div class="medidor"><i style="width:${nF?pagas/nF*100:0}%"></i></div>',
                  '<small>${pagas} de ${nF} pagas</small>${pauz(pagas,nF)}')
    if arquivo in ("v4-painel.html", "v41-painel.html", "v42-painel.html"):
        t = troca(t, "let P={paleta:'caderno',tema:'sistema',fase:'entrar',feito:false};",
                  "let P={paleta:'grafite',tema:'escuro',fase:'entrar',feito:false};")
        t = troca(t, "$$('.nav button').forEach(x=>x.setAttribute('aria-selected'", "$$('.nav button[data-aba]').forEach(x=>x.setAttribute('aria-selected'")
        velho = "function renderTopo(){conta($('#slv'),livre(HOJE));const ft=$('#fitaTopo');if(ft)ft.innerHTML=fita(HOJE)}"
        novo = ("function renderTopo(){const t=$('#chatTop');if(!t.querySelector('.ola'))t.innerHTML=`<p class=\"hoje\"><i></i>Terça, 12 de janeiro</p>"
                "<h1 class=\"ola\">Oi, Kalebe. Em janeiro <span class=\"etq\" id=\"olaChip\"><span id=\"olaVerbo\">sobram</span> <b id=\"slv\" data-v=\"0\">R$ 0</b></span><span id=\"olaFim\"> livres.</span></h1>"
                "<button type=\"button\" class=\"fitaTopo\" data-a=\"aba\" data-aba=\"ano\"><span id=\"fitaTopo\"></span><span class=\"ver\">ver o ano ›</span></button>`;"
                "const l=livre(HOJE);$('#olaChip').className='etq '+status(HOJE);$('#olaVerbo').textContent=l<0?'faltam':'sobram';"
                "$('#olaFim').textContent=l<0?'. Dá para ajustar em Seu ano.':' livres. O que vai ser hoje?';conta($('#slv'),Math.abs(l));$('#fitaTopo').innerHTML=fita(HOJE);trilho()}")
        js = JS_V4.replace("__LOGO__", logo(30))
        if arquivo in ("v41-painel.html", "v42-painel.html"):
            v42 = arquivo == "v42-painel.html"
            novo = novo.replace("$('#fitaTopo').innerHTML=fita(HOJE)", "$('#fitaTopo').innerHTML=fita(HOJE)+legenda(HOJE)")
            if v42:
                novo = NOVO_42.replace("__MINI__", logo(22))
                js = js.replace('data-a="irAno"', 'data-a="fm"').replace(
                    '<div class="v4-logo v4-pc">' + logo(30) + 'appFinanceiro</div>',
                    '<div class="v4-logo v4-pc">' + logo(30) + '<span>appFinanceiro<small>isso cabe?</small></span></div>')
            ini = js.index("function trilho(){")
            fim = js.index("const mc=$('#mesCard');if(mc)mc.innerHTML=cartaoMes()}", ini) + len("const mc=$('#mesCard');if(mc)mc.innerHTML=cartaoMes()}")
            js = js[:ini] + (TRILHO_42 if v42 else TRILHO_41) + js[fim:] + (JS_42.replace("__LOGO__", logo(28)) + JS_42B if v42 else JS_41)
            t = troca(t, "render(nova);const b=$('#t-'+nova);", "render(nova);trilho();const b=$('#t-'+nova);")
        t = troca(t, velho, novo)
        t = troca(t, "/* ---------- início ---------- */", js + "\n/* ---------- início ---------- */")
        if arquivo == "v42-painel.html":
            # âmbar só para mês apertado
            for velho in ('selo warn">conferir', 'selo warn">vence em 5 dias', 'selo warn">autorização vence em 5 dias'):
                t = troca(t, velho, velho.replace("warn", "voce"))
            t = troca(t, 'id="cardAut" style="margin-top:12px;background:var(--warn-bg)', 'id="cardAut" style="margin-top:12px;background:var(--accent-soft)')
            # identidade: slogan com a etiqueta no Entrar, pauzinhos no "pensando", convite do "cabe?" no chat
            t = troca(t, '<div style="margin-top:28px"><h1>Entrar</h1>',
                      '<p class="slogan"><span class="etq">Isso cabe?</span> A resposta sai da sua sobra, mês a mês.</p><div style="margin-top:28px"><h1>Entrar</h1>')
            t = t.replace("__TALLY__", TALLY).replace("__RISCO__", RISCO)
            # 4: a legenda dos desejos acompanha a fita
            t = troca(t, '<i style="background:var(--accent)"></i>Desejos', '<i style="background:var(--ink)"></i>Desejos')
            # "Mais" vira "Ajustes": fica o que é ajuste; o que explica a sobra fica na conta do mês
            t = troca(t, "mais:['Mais',I.mais]", "mais:['Ajustes',I.mais]")
            t = troca(t, '<h1>Mais</h1><p class="sub">Cadastros, banco e conta</p>', '<h1>Ajustes</h1><p class="sub">Banco, conta e cadastros</p>')
            t = troca(t, '<h2>Cadastros</h2><div class="card menu">${Object.entries(CADS).map(',
                      '<h2>Cadastros</h2><p class="fraco" style="margin:0 0 8px">Entradas, contas fixas, dia a dia, parcelados, dívidas e contas futuras ficam na conta do mês, onde explicam a sobra. <button type="button" class="link" data-a="fm">Abrir a conta do mês</button></p><div class="card menu">${Object.entries(CADS).filter(([k])=>k==="cartoes"||k==="categorias").map(')
            t = troca(t, '${sv(I.volta,20)}Mais</button>', '${sv(I.volta,20)}Voltar</button>', n=2)
            t = t.replace("Chat, Seu ano, Lançamentos e Mais.", "Chat, Seu ano, Lançamentos e Ajustes.")
            t = troca(t, 'placeholder="Pergunte ou anote um gasto"', 'placeholder="Isso cabe? Ou anote um gasto"')
            # blocos de Lançamentos: iguais, com pauzinhos nas contas pagas, e cada um abre o cadastro dele
            ini = t.index("$('#bento').innerHTML=`")
            fim = t.index("\n conta($('#b1')", ini)
            t = t[:ini] + BENTO_42 + t[fim:]
            t = troca(t, "function renderLanc(){", PAUZ_JS + "function renderLanc(){")
            # simular a falha do banco na folha do protótipo
            t = troca(t, '<p style="font-weight:600;margin-top:4px">Versão</p>',
                      '<p style="font-weight:600;margin-top:4px">Testar</p><div class="respostas"><button type="button" class="resp" data-a="simFalha">Banco não atualizou</button></div><p style="font-weight:600;margin-top:4px">Versão</p>')
            # ícone da aba com a marca
            fav = logo(48).replace("var(--card)", "#FFFFFF").replace("var(--ink)", "#0E1014").replace("var(--ok-fita)", "#4CC38A").replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"')
            t = troca(t, '<link rel="preconnect"', f'<link rel="icon" href="data:image/svg+xml,{quote(fav)}">\n<link rel="preconnect"')
            # letras em rem: acompanham a letra maior escolhida no celular
            t = re.sub(r"font-size:(\d+(?:\.\d+)?)px", lambda m: f"font-size:{float(m.group(1)) / 16:g}rem", t)
            t = t.replace("font:16px", "font:1rem")
    (AQUI / arquivo).write_text(t, encoding="utf-8")
    print("ok", arquivo)


for arq, rot in VERSOES:
    montar(arq, rot)
