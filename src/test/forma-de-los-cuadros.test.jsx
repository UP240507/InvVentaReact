// La forma común de los cuadros.
//
// Cada cuadro traía su propio velo, y el de operación salía de `--ops-ink`,
// que en el tema oscuro es CREMA: al abrir un cuadro de noche la pantalla de
// atrás se aclaraba en vez de apagarse. Esto cuida que no vuelva a pasar.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Modal, ConfirmModal } from '../components/ui/Adm';
import { OpsModal } from '../components/ui/Ops';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const archivosJsx = (dir = RAIZ) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) return archivosJsx(ruta);
    return e.name.endsWith('.jsx') && !e.name.includes('.test.') ? [ruta] : [];
  });

describe('la forma común de los cuadros', () => {
  it('ningún cuadro se inventa su velo: todos usan `velo`', () => {
    // Un velo es un fondo translúcido a pantalla completa. Las pantallas de
    // carga y las texturas también son `fixed inset-0`, pero no translúcidas.
    const culpables = [];
    for (const archivo of archivosJsx()) {
      const lineas = fs.readFileSync(archivo, 'utf8').split('\n');
      lineas.forEach((linea, i) => {
        if (
          /fixed inset-0/.test(linea) &&
          /\bbg-[a-z-]+\/\d+/.test(linea) &&
          !/pointer-events-none/.test(linea)
        )
          culpables.push(`${path.relative(RAIZ, archivo)}:${i + 1}`);
      });
    }
    expect(culpables).toEqual([]);
  });

  it.each([
    ['Modal', <Modal key="a" titulo="Un título largo" onClose={vi.fn()} />],
    [
      'ConfirmModal',
      <ConfirmModal
        key="b"

        titulo="Un título largo"
        onCancelar={vi.fn()}
        onConfirmar={vi.fn()}
      />,
    ],
    [
      'OpsModal',
      <OpsModal key="c" titulo="Un título largo" onClose={vi.fn()} />,
    ],
  ])('%s lleva el velo común y no recorta su título', (_n, cuadro) => {
    const { container } = render(cuadro);
    expect(container.ownerDocument.querySelector('.fixed.velo')).not.toBeNull();
    const titulo = screen.getByText('Un título largo');
    expect(titulo.className).not.toMatch(/truncate/);
  });
});
