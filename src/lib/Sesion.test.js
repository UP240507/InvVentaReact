import { describe, it, expect } from 'vitest';
import { sesionDeToken } from './Sesion';

const b64url = (o) =>
  btoa(JSON.stringify(o))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const token = (cuerpo) => `h.${b64url(cuerpo)}.firma`;

describe('sesionDeToken (H32)', () => {
  it('saca el session_id del JWT', () => {
    expect(
      sesionDeToken(
        token({ sub: 'u', session_id: '11111111-1111-4111-8111-111111111111' }),
      ),
    ).toBe('11111111-1111-4111-8111-111111111111');
  });

  it('sin claim, o con basura, da null y no truena', () => {
    expect(sesionDeToken(token({ sub: 'u' }))).toBeNull();
    expect(sesionDeToken('no-es-un-jwt')).toBeNull();
    expect(sesionDeToken('a.%%%.b')).toBeNull();
    expect(sesionDeToken(undefined)).toBeNull();
  });

  it('lee el base64url con guiones y sin relleno', () => {
    // Un cuerpo que en base64 normal llevaría «+» y «/».
    const t = token({ session_id: 's', x: '>>>???' });
    expect(t).not.toMatch(/[+/=]/);
    expect(sesionDeToken(t)).toBe('s');
  });
});
