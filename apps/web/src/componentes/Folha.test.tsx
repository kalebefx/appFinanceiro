import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { Folha } from './Folha';

function Tela({ comTitulo = false }: { comTitulo?: boolean }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberta(true)}>
        Abrir
      </button>
      {aberta && (
        <Folha rotulo="Teste" aoFechar={() => setAberta(false)}>
          {comTitulo && (
            <h3 tabIndex={-1} data-foco>
              Título
            </h3>
          )}
          <button type="button" className="btn">
            Primeiro
          </button>
          <button type="button">Último</button>
        </Folha>
      )}
    </>
  );
}

function abrir() {
  const botao = screen.getByRole('button', { name: 'Abrir' });
  botao.focus();
  fireEvent.click(botao);
  return botao;
}

test('o foco entra na folha e volta ao botão que a abriu', () => {
  render(<Tela />);
  const botao = abrir();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Primeiro' }));

  fireEvent.keyDown(window, { key: 'Escape' });

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(botao);
});

test('a folha que marca um título põe o foco nele', () => {
  render(<Tela comTitulo />);
  abrir();
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Título' }));
});

test('o Tab não sai da folha aberta', () => {
  render(<Tela />);
  abrir();
  const primeiro = screen.getByRole('button', { name: 'Primeiro' });
  const ultimo = screen.getByRole('button', { name: 'Último' });

  ultimo.focus();
  fireEvent.keyDown(ultimo, { key: 'Tab' });
  expect(document.activeElement).toBe(primeiro);

  fireEvent.keyDown(primeiro, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(ultimo);
});
