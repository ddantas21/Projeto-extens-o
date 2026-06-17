/* animation.js — Hospital reception canvas particles */

(function () {
  const configs = [
    { canvasId: 'canvas-login',    color: '#3BAE8A' },
    { canvasId: 'canvas-register', color: '#3BAE8A' },
    { canvasId: 'canvas-lobby',    color: '#3BAE8A' },
  ];

  class Particle {
    constructor(canvas, color) {
      this.canvas = canvas;
      this.color  = color;
      this.reset();
    }
    reset() {
      const c = this.canvas;
      this.x  = Math.random() * c.width;
      this.y  = Math.random() * c.height;
      this.r  = Math.random() * 2.5 + 0.8;
      this.vx = (Math.random() - 0.5) * 0.3;
      this.vy = (Math.random() - 0.5) * 0.3;
      this.a  = Math.random() * 0.12 + 0.04;
    }
    update() {
      this.x += this.vx;
      this.y += this.vy;
      const c = this.canvas;
      if (this.x < 0 || this.x > c.width)  this.vx *= -1;
      if (this.y < 0 || this.y > c.height) this.vy *= -1;
    }
    draw(ctx) {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = this.color + Math.round(this.a * 255).toString(16).padStart(2,'0');
      ctx.fill();
    }
  }

  class CrossSymbol {
    constructor(canvas, color) {
      this.canvas = canvas;
      this.color  = color;
      this.reset();
    }
    reset() {
      const c = this.canvas;
      this.x  = Math.random() * c.width;
      this.y  = Math.random() * c.height;
      this.size = Math.random() * 10 + 6;
      this.vy   = -(Math.random() * 0.4 + 0.1);
      this.a    = Math.random() * 0.07 + 0.02;
    }
    update() {
      this.y += this.vy;
      if (this.y + this.size < 0) this.reset();
    }
    draw(ctx) {
      const s = this.size;
      const t = s * 0.3;
      ctx.fillStyle = this.color + Math.round(this.a * 255).toString(16).padStart(2,'0');
      ctx.fillRect(this.x - t/2, this.y - s/2, t, s);
      ctx.fillRect(this.x - s/2, this.y - t/2, s, t);
    }
  }

  function initCanvas(cfg) {
    const canvas = document.getElementById(cfg.canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    function resize() {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    const PARTICLE_COUNT = 60;
    const CROSS_COUNT    = 14;
    const CONNECT_DIST   = 100;

    const particles = Array.from({ length: PARTICLE_COUNT }, () => new Particle(canvas, cfg.color));
    const crosses   = Array.from({ length: CROSS_COUNT },    () => new CrossSymbol(canvas, cfg.color));

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Lines between close particles
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx   = particles[i].x - particles[j].x;
          const dy   = particles[i].y - particles[j].y;
          const dist = Math.sqrt(dx*dx + dy*dy);
          if (dist < CONNECT_DIST) {
            const a = (1 - dist / CONNECT_DIST) * 0.06;
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.strokeStyle = cfg.color + Math.round(a * 255).toString(16).padStart(2,'0');
            ctx.lineWidth   = 0.8;
            ctx.stroke();
          }
        }
      }

      particles.forEach(p => { p.update(); p.draw(ctx); });
      crosses.forEach(c => { c.update(); c.draw(ctx); });

      requestAnimationFrame(draw);
    }
    draw();
  }

  // Init after DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => configs.forEach(initCanvas));
  } else {
    configs.forEach(initCanvas);
  }
})();
