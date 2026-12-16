// Portréty postav kreslené kódem (48×48, pro větší velikost stačí ctx.scale)
export function drawPortrait(c, m) {
  const x = c.getContext('2d');
  const f = m.face;
  x.clearRect(0, 0, 48, 48);
  const bg = x.createLinearGradient(0, 0, 0, 48);
  bg.addColorStop(0, '#2c2620'); bg.addColorStop(1, '#14110e');
  x.fillStyle = bg; x.fillRect(0, 0, 48, 48);
  const tunic = { 'Válečník': '#6a3a2a', 'Zvědka': '#3a5a32', 'Mystik': '#3a3a6a', 'Léčitelka': '#c8c0a8', 'Poutník': '#5a4630' }[m.cls] || '#555';
  x.fillStyle = tunic; x.beginPath(); x.ellipse(24, 50, 20, 12, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = f.skin; x.fillRect(20, 32, 8, 7);
  if (f.long) { x.fillStyle = f.hair; x.fillRect(12, 16, 24, 24); }
  if (f.braid) { x.fillStyle = f.hair; x.fillRect(31, 22, 5, 18); x.fillStyle = '#6a3014'; x.fillRect(31, 38, 5, 2); }
  x.fillStyle = f.skin; x.beginPath(); x.ellipse(24, 22, 10, 12, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = f.hair;
  x.beginPath(); x.ellipse(24, 14, 11, 7, 0, Math.PI, 0); x.fill();
  x.fillRect(13, 13, 3, 8); x.fillRect(32, 13, 3, 8);
  if (f.bun) { x.beginPath(); x.arc(24, 7, 5, 0, Math.PI * 2); x.fill(); }
  if (f.beard) { x.beginPath(); x.ellipse(24, 29, 9, 7, 0, 0, Math.PI); x.fill(); x.fillRect(15, 25, 18, 5); }
  // oči a obočí
  x.fillStyle = '#f0e8e0'; x.fillRect(18, 20, 5, 3); x.fillRect(26, 20, 5, 3);
  x.fillStyle = f.eyes; x.fillRect(20, 20, 2, 3); x.fillRect(28, 20, 2, 3);
  x.fillStyle = f.hair; x.fillRect(17, 18, 6, 1); x.fillRect(26, 18, 6, 1);
  x.fillStyle = '#7a4a3a'; x.fillRect(23, 23, 2, 4);
  if (!f.beard) { x.fillStyle = '#8a3a3a'; x.fillRect(21, 29, 7, 1); }
  if (f.scar) { x.strokeStyle = '#9a4a4a'; x.lineWidth = 1; x.beginPath(); x.moveTo(29, 16); x.lineTo(33, 26); x.stroke(); }
  if (m.dead) {
    x.fillStyle = 'rgba(10,8,8,0.82)'; x.fillRect(0, 0, 48, 48);
    x.fillStyle = '#d8d0bc'; x.beginPath(); x.arc(24, 20, 10, 0, Math.PI * 2); x.fill(); x.fillRect(18, 26, 12, 8);
    x.fillStyle = '#111'; x.fillRect(18, 17, 5, 5); x.fillRect(26, 17, 5, 5); x.fillRect(23, 24, 2, 3);
  }
}
