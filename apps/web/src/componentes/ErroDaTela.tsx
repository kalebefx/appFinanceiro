// Nunca tela em branco: se algo falha ao desenhar (um dado fora do esperado), a pessoa vê o que aconteceu
// e pode tentar de novo. "Tentar de novo" espera o `aoTentarDeNovo` (buscar tudo outra vez no servidor)
// e desenha de novo. O guardado não é jogado fora: sem internet, ele é tudo o que a pessoa tem.
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  aoTentarDeNovo: () => Promise<unknown>;
  children: ReactNode;
}

interface Estado {
  falhou: boolean;
  tentando: boolean;
}

export class ErroDaTela extends Component<Props, Estado> {
  override state: Estado = { falhou: false, tentando: false };

  static getDerivedStateFromError(): Partial<Estado> {
    return { falhou: true, tentando: false };
  }

  private tentarDeNovo(): void {
    this.setState({ tentando: true });
    void this.props
      .aoTentarDeNovo()
      .catch(() => undefined)
      .finally(() => this.setState({ falhou: false, tentando: false }));
  }

  override componentDidCatch(erro: Error, info: ErrorInfo): void {
    console.error('A tela falhou ao desenhar', erro, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.falhou) return this.props.children;
    return (
      <main className="app">
        <div className="card estado" role="alert">
          <p>Algo deu errado ao mostrar esta tela. Tente de novo.</p>
          <button
            type="button"
            className="btn sec"
            disabled={this.state.tentando}
            aria-busy={this.state.tentando}
            onClick={() => this.tentarDeNovo()}
          >
            Tentar de novo
          </button>
        </div>
      </main>
    );
  }
}
