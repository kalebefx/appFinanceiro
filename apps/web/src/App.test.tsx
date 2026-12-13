import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from './App';

test('a tela abre', () => {
  render(<App />);
  expect(screen.getByRole('main')).toBeTruthy();
});
