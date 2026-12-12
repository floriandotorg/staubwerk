export const drawBrush = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, time: number, active: boolean, dust: number, collected: number) => {
  const size = Math.max(25, Math.min(92, radius));
  const phase = active ? time * 13 : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#28221b99';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = active ? '#ffe19e' : '#fff3cebb';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.lineDashOffset = -time * 9;
  ctx.stroke();
  ctx.setLineDash([]);
  if (active && dust > 0) {
    for (let n = 0; n < 34; ++n) {
      const t = (time * 2.4 + n * 0.618) % 1;
      const a = n * 2.4;
      const reach = radius * t * (0.55 + (n % 5) * 0.17);
      ctx.fillStyle = n % 3 === 0 ? '#3d3933' : '#fff1cb';
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * reach, Math.sin(a) * reach - size * t * (1 - t), (1 + n % 3) * (1 - t * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.save();
  ctx.rotate(0.65 + Math.sin(phase) * 0.48);
  ctx.translate(size * Math.sin(phase) * 0.3, 0);
  ctx.scale(size / 72, size / 72);
  ctx.shadowColor = '#17171799';
  ctx.shadowOffsetY = 3;
  ctx.shadowBlur = 4;
  ctx.fillStyle = '#422b21';
  ctx.beginPath();
  ctx.roundRect(-4, -78, 8, 84, 4);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#de9953';
  ctx.fillRect(-2, -75, 4, 76);
  ctx.fillStyle = '#e9e1d4';
  ctx.fillRect(-4, -11, 8, 9);
  ctx.lineCap = 'round';
  for (let n = 0; n < 21; ++n) {
    const offset = n - 10;
    ctx.strokeStyle = ['#7e4c25', '#ffcf68', '#db963f'][n % 3];
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(offset * 1.8, 5);
    ctx.quadraticCurveTo(offset * 2, 15, offset * 2.4 - Math.cos(phase) * (active ? 5 : 0), 25 - n % 4);
    ctx.stroke();
  }
  ctx.fillStyle = '#303542';
  ctx.beginPath();
  ctx.roundRect(-22, -3, 44, 13, 4);
  ctx.fill();
  ctx.fillStyle = '#efa944';
  ctx.fillRect(-19, 0, 38, 4);
  ctx.restore();
  if (active && collected > 0) {
    const label = `+${collected.toLocaleString('de-DE')} Staub`;
    ctx.font = '600 15px "Barlow Condensed"';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#131920eb';
    const width = ctx.measureText(label).width + 20;
    ctx.beginPath();
    ctx.roundRect(-width / 2, size + 8, width, 25, 6);
    ctx.fill();
    ctx.fillStyle = '#ffda82';
    ctx.fillText(label, 0, size + 26);
  }
  ctx.restore();
};
