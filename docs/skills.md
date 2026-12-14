# appFinanceiro — Skills do Claude Code

Registro das skills que o Claude Code usou neste projeto. Começou em 12/12/2026.

**Regra:** uma skill só entra aqui **depois de usada** no projeto, com a data, a tarefa em que foi usada e se ajudou. Skill instalada que ainda não foi usada não entra.

As skills de marketing vêm do pacote `coreyhaines31/marketingskills` e ficam em `.claude/skills/`, dentro do repositório, para os dois terem as mesmas. O que foi instalado está anotado no `skills-lock.json`, na raiz. Para instalar outra do pacote, rode na raiz do repositório: `npx skills add coreyhaines31/marketingskills --agent claude-code`.

## Usadas

| Skill | Pacote | Primeiro uso | Para quê | Ajudou? |
| --- | --- | --- | --- | --- |
| `brainstorming` | superpowers | 12/12/2026 | Revisar as etapas 1 a 6 antes do design doc, com um leitor de fora (subagente) procurando furos e contradições | Sim: achou 7 perguntas abertas e 11 textos desatualizados |
| `writing-plans` | superpowers | 13/12/2026 | Etapa 16: o plano da S01, com tarefas pequenas, interfaces e os testes de cada RN | A confirmar na S01 |
| `appfinanceiro-dev` | do projeto | 13/12/2026 | S01: como cada card é feito, do plano ao PR (documentação manda, comandos, números do `core`) | Sim: a divergência entre a tela e o contrato foi resolvida pela documentação |
| `test-driven-development` | superpowers | 13/12/2026 | S01, Tarefa 8: os testes de lançamentos, baixas e meses escritos e vistos falhar antes do código | Sim: o teste de ponta a ponta achou a tela mandando `true` onde o contrato pede `1` |
