import { netToSeller, platformCommission, round2, toFixed2 } from './money.util';

describe('money.util — política de redondeo (CLAUDE.md §6)', () => {
  it('round2 redondea half-up a 2 decimales', () => {
    expect(round2('149.9985').toFixed(2)).toBe('150.00');
    expect(round2('10.005').toFixed(2)).toBe('10.01');
  });

  it('platformCommission = gross * rate, redondeada', () => {
    expect(toFixed2(platformCommission('1000.00', '0.15'))).toBe('150.00');
    expect(toFixed2(platformCommission('999.99', '0.15'))).toBe('150.00'); // 149.9985 → 150.00
  });

  it('netToSeller = gross - fee - gatewayFee (residual absorbe el redondeo)', () => {
    expect(toFixed2(netToSeller('1000', '150', '30'))).toBe('820.00');
    expect(toFixed2(netToSeller('1000', '0', '0'))).toBe('1000.00'); // sin fees
  });

  it('split reconcilia 1:1: gross == fee + net (+ gatewayFee)', () => {
    const gross = '1000.00';
    const fee = platformCommission(gross, '0.15');
    const net = netToSeller(gross, fee, '0');
    expect(toFixed2(round2(fee).add(net))).toBe('1000.00');
  });
});
