// Nunca tela em branco: se algo falha ao desenhar (um dado fora do esperado), a pessoa vê o que aconteceu
// e pode tentar de novo. "Tentar de novo" joga fora o guardado, que pode ser o próprio dado que quebrou,
// e busca tudo outra vez no servidor.
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  aoTentarDeNovo: () => void;
  children: ReactNode;
}

export class ErroDaTela extends Component<Props, { falhou: boolean }> {
  override state = { falhou: false };

  static getDerivedStateFromError(): { falhou: boolean } {
    return { falhou: true };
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
            onClick={() => {
              this.props.aoTentarDeNovo();
              this.setState({ falhou: false });
            }}
          >
            Tentar de novo
          </button>
        </div>
      </main>
    );
  }
}
