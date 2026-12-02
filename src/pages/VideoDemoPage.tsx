import React, { useEffect, useRef, useState, useCallback } from 'react';
import { navigate } from '../App';

interface SubtitleSegment {
  start: number;
  end: number;
  text: string;
  hindi?: boolean;
}

const SUBTITLES: SubtitleSegment[] = [
  { start: 0.0, end: 5.0, text: "Most EdTech today traps students into two extremes." },
  { start: 5.0, end: 13.0, text: "Either they passively watch pre-recorded videos or struggle with clumsy sliders and menus on screen." },
  { start: 13.0, end: 22.0, text: "And when you're in the zone with a notebook and pen, stopping to type or navigate through software completely breaks your flow." },
  { start: 22.5, end: 27.5, text: "ChalkTalk bridges that gap with a voice-first learning canvas." },
  { start: 28.0, end: 38.0, text: "You stay with your paper and pen, talk to the board naturally in everyday English, and it speaks back while drawing the concept live." },
  { start: 39.0, end: 44.5, text: "Let's ask it a question in English: Explain quadratic equations with an example." },
  { start: 45.0, end: 56.5, text: "ChalkTalk answers aloud, plots the coordinate axes, and sketches the parabola live, explaining how the squared term creates that distinct curved symmetry." },
  { start: 57.0, end: 59.0, text: "Now, let's ask this in Hindi." },
  { start: 59.0, end: 63.5, text: "Mujhe quadratic equations ka concept explain karo.", hindi: true },
  { start: 64.0, end: 69.0, text: "Now, it illustrates how the curve behaves and why it opens upward." },
  { start: 69.0, end: 77.0, text: "And it is very helpful because it turns an abstract formula into immediate visual intuition." },
  { start: 77.5, end: 82.5, text: "Now, real understanding doesn't happen by memorizing formulas from a screen." },
  { start: 82.5, end: 89.5, text: "It happens when you can question, you can observe, and you can visualize with your own words." },
  { start: 90.0, end: 94.5, text: "ChalkTalk: Don't just memorize the equation, bring it to life." },
];

export default function VideoDemoPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(94.5);
  const [isRecording, setIsRecording] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Ease in-out cubic
  const easeInOutCubic = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  // Render Frame at timestamp `t`
  const renderFrame = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = 1920;
      const h = 1080;

      // 1. Studio Backdrop (Slate Dark with warm spotlight)
      ctx.save();
      const bgGrad = ctx.createRadialGradient(w / 2, h / 2, 200, w / 2, h / 2, 1100);
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(0.6, '#090d16');
      bgGrad.addColorStop(1, '#020408');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle ambient background grid
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.02)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // -------------------------------------------------------------
      // SCENE 1: The Problem (t: 0 - 22.5s)
      // -------------------------------------------------------------
      if (t < 22.5) {
        const p1 = Math.min(t / 2, 1);
        ctx.globalAlpha = p1;

        // Header Title
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 24px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('THE EDTECH PARADOX', w / 2, 120);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 50px "Inter", sans-serif';
        ctx.fillText('Why Science & Math Feel Impossible to Grasp', w / 2, 180);

        // Card 1: Passive Video Solvers (Left)
        const leftCardX = w / 2 - 460;
        const cardY = 260;
        const cardW = 420;
        const cardH = 460;

        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#ef444455';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(leftCardX, cardY, cardW, cardH, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 22px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('❌ Extreme 1: Passive Videos', leftCardX + cardW / 2, cardY + 50);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '16px "Inter", sans-serif';
        ctx.fillText('Watching someone else solve equations', leftCardX + cardW / 2, cardY + 85);

        // Fake video player
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.roundRect(leftCardX + 30, cardY + 120, cardW - 60, 200, 10);
        ctx.fill();

        // Play icon
        ctx.fillStyle = '#ef4444aa';
        ctx.beginPath();
        ctx.arc(leftCardX + cardW / 2, cardY + 220, 32, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(leftCardX + cardW / 2 - 8, cardY + 208);
        ctx.lineTo(leftCardX + cardW / 2 + 12, cardY + 220);
        ctx.lineTo(leftCardX + cardW / 2 - 8, cardY + 232);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#64748b';
        ctx.font = '15px "Inter", sans-serif';
        ctx.fillText('Zero active engagement · Pure memorization', leftCardX + cardW / 2, cardY + 380);

        // Card 2: Clumsy Menus & Sliders (Right)
        const rightCardX = w / 2 + 40;
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#ef444455';
        ctx.beginPath();
        ctx.roundRect(rightCardX, cardY, cardW, cardH, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 22px "Inter", sans-serif';
        ctx.fillText('❌ Extreme 2: Clumsy Sliders', rightCardX + cardW / 2, cardY + 50);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '16px "Inter", sans-serif';
        ctx.fillText('Hundreds of buttons & tiny sliders', rightCardX + cardW / 2, cardY + 85);

        // Fake cluttered sliders
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.roundRect(rightCardX + 30, cardY + 120, cardW - 60, 200, 10);
        ctx.fill();

        for (let s = 0; s < 3; s++) {
          const sy = cardY + 150 + s * 45;
          ctx.fillStyle = '#334155';
          ctx.fillRect(rightCardX + 60, sy, cardW - 120, 8);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(rightCardX + 60 + (s === 0 ? 80 : s === 1 ? 200 : 130), sy + 4, 10, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#64748b';
        ctx.font = '15px "Inter", sans-serif';
        ctx.fillText('Breaks physical notebook & pen study flow', rightCardX + cardW / 2, cardY + 380);

        // Bottom takeaway tag
        if (t > 13.0) {
          ctx.fillStyle = '#f87171';
          ctx.font = '600 24px "Inter", sans-serif';
          ctx.fillText('⚠️ Stopping to type or tweak sliders breaks deep concentration.', w / 2, 790);
        }
      }

      // -------------------------------------------------------------
      // SCENE 2: The Solution — ChalkTalk (t: 22.5 - 38.5s)
      // -------------------------------------------------------------
      else if (t >= 22.5 && t < 38.5) {
        const p2 = Math.min((t - 22.5) / 1.5, 1);
        ctx.globalAlpha = p2;

        ctx.fillStyle = '#38bdf8';
        ctx.font = '600 22px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('THE VOICE-FIRST CLASSROOM', w / 2, 130);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 54px "Inter", sans-serif';
        ctx.fillText('ChalkTalk: Natural Speech Meets Live Math', w / 2, 195);

        // Large Chalkboard Mockup
        const bX = 260;
        const bY = 270;
        const bW = 1400;
        const bH = 580;

        // Wooden frame
        ctx.fillStyle = '#3b2f2f';
        ctx.beginPath();
        ctx.roundRect(bX - 12, bY - 12, bW + 24, bH + 24, 16);
        ctx.fill();

        // Slate
        ctx.fillStyle = '#16241d';
        ctx.beginPath();
        ctx.roundRect(bX, bY, bW, bH, 12);
        ctx.fill();

        // Central Voice Orb
        const orbX = bX + bW / 2;
        const orbY = bY + bH / 2;
        const pulse = Math.sin(t * 4) * 15;

        // Pulsing rings
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(orbX, orbY, 90 + pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.beginPath();
        ctx.arc(orbX, orbY, 65 + pulse * 0.5, 0, Math.PI * 2);
        ctx.stroke();

        // Solid core orb
        const orbGrad = ctx.createRadialGradient(orbX, orbY, 5, orbX, orbY, 50);
        orbGrad.addColorStop(0, '#ffffff');
        orbGrad.addColorStop(0.4, '#38bdf8');
        orbGrad.addColorStop(1, '#0284c7');
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(orbX, orbY, 48, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 26px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Keep your pen in hand. Just talk.', orbX, orbY + 150);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '18px "Inter", sans-serif';
        ctx.fillText('Understands English, Hindi, and code-switched Hinglish effortlessly.', orbX, orbY + 190);
      }

      // -------------------------------------------------------------
      // SCENE 3: English Interaction — Quadratic Parabola (t: 38.5 - 56.5s)
      // -------------------------------------------------------------
      else if (t >= 38.5 && t < 56.5) {
        const sceneT = t - 38.5;

        // Big Chalkboard
        const bX = 180;
        const bY = 120;
        const bW = 1560;
        const bH = 760;

        ctx.fillStyle = '#3b2f2f';
        ctx.beginPath();
        ctx.roundRect(bX - 12, bY - 12, bW + 24, bH + 24, 16);
        ctx.fill();

        ctx.fillStyle = '#16241d';
        ctx.beginPath();
        ctx.roundRect(bX, bY, bW, bH, 12);
        ctx.fill();

        // Speech Prompt Bubble (Top Left)
        ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bX + 40, bY + 40, 780, 70, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 15px "Inter", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('STUDENT (ENGLISH):', bX + 60, bY + 68);

        ctx.fillStyle = '#ffffff';
        ctx.font = '600 20px "Inter", sans-serif';
        ctx.fillText('“Explain quadratic equations with an example.”', bX + 225, bY + 68);

        // Assistant Caption
        if (sceneT > 6.0) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.strokeStyle = '#a7f3d0';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bX + 40, bY + 125, 780, 60, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#a7f3d0';
          ctx.font = 'bold 14px "Inter", sans-serif';
          ctx.fillText('CHALKTALK:', bX + 60, bY + 152);

          ctx.fillStyle = '#f1f5f9';
          ctx.font = '16px "Inter", sans-serif';
          ctx.fillText('y = x² forms a smooth U-shaped curve called a parabola.', bX + 160, bY + 152);
        }

        // Chalkboard Coordinate System
        const originX = bX + bW / 2 + 100;
        const originY = bY + bH - 140;

        // Draw Axes
        const axesProgress = Math.min(sceneT / 4, 1);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
        ctx.lineWidth = 2.5;

        // X Axis
        ctx.beginPath();
        ctx.moveTo(originX - 350 * axesProgress, originY);
        ctx.lineTo(originX + 350 * axesProgress, originY);
        ctx.stroke();

        // Y Axis
        ctx.beginPath();
        ctx.moveTo(originX, originY);
        ctx.lineTo(originX, originY - 450 * axesProgress);
        ctx.stroke();

        // Axis labels
        if (axesProgress >= 1) {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
          ctx.font = 'bold 16px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('X', originX + 370, originY + 5);
          ctx.fillText('Y', originX, originY - 465);

          // Grid ticks
          ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
          ctx.font = '12px monospace';
          for (let tick = -3; tick <= 3; tick++) {
            if (tick === 0) continue;
            const tx = originX + tick * 90;
            ctx.fillText(`${tick}`, tx, originY + 22);
            ctx.fillRect(tx - 0.5, originY - 4, 1, 8);
          }
        }

        // Draw Parabola Curve (y = x²)
        if (sceneT > 6.0) {
          const curveP = Math.min((sceneT - 6.0) / 7.0, 1);
          const maxPlotX = 2.4 * easeInOutCubic(curveP);

          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 4;
          ctx.beginPath();

          for (let px = -maxPlotX; px <= maxPlotX; px += 0.05) {
            const py = px * px;
            const cx = originX + px * 90;
            const cy = originY - py * 75;
            if (px === -maxPlotX) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
          }
          ctx.stroke();

          // Equation Chalk Badge
          ctx.fillStyle = '#60a5fa';
          ctx.font = 'bold 36px "Patrick Hand", "Chalkboard SE", cursive';
          ctx.textAlign = 'left';
          ctx.fillText('y = x²', originX + 180, originY - 320);

          // Key points callout
          if (curveP > 0.6) {
            const points = [
              { x: 0, y: 0, label: 'Vertex (0, 0)' },
              { x: 1, y: 1, label: '(1, 1)' },
              { x: -1, y: 1, label: '(-1, 1)' },
              { x: 2, y: 4, label: '(2, 4)' },
              { x: -2, y: 4, label: '(-2, 4)' },
            ];

            points.forEach((pt) => {
              const cx = originX + pt.x * 90;
              const cy = originY - pt.y * 75;
              ctx.fillStyle = '#fbbf24';
              ctx.beginPath();
              ctx.arc(cx, cy, 5, 0, Math.PI * 2);
              ctx.fill();

              ctx.fillStyle = '#f8fafc';
              ctx.font = '13px monospace';
              ctx.textAlign = pt.x >= 0 ? 'left' : 'right';
              ctx.fillText(pt.label, cx + (pt.x >= 0 ? 10 : -10), cy - 6);
            });
          }
        }
      }

      // -------------------------------------------------------------
      // SCENE 4: Hindi Interaction — Understanding the Curve (t: 56.5 - 77.0s)
      // -------------------------------------------------------------
      else if (t >= 56.5 && t < 77.0) {
        const sceneT = t - 56.5;

        const bX = 180;
        const bY = 120;
        const bW = 1560;
        const bH = 760;

        ctx.fillStyle = '#3b2f2f';
        ctx.beginPath();
        ctx.roundRect(bX - 12, bY - 12, bW + 24, bH + 24, 16);
        ctx.fill();

        ctx.fillStyle = '#16241d';
        ctx.beginPath();
        ctx.roundRect(bX, bY, bW, bH, 12);
        ctx.fill();

        // Speech Prompt Bubble (Top Left - Hindi)
        ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bX + 40, bY + 40, 820, 70, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f59e0b';
        ctx.font = 'bold 15px "Inter", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('STUDENT (HINDI):', bX + 60, bY + 68);

        ctx.fillStyle = '#ffffff';
        ctx.font = '600 20px "Inter", sans-serif';
        ctx.fillText('“Mujhe Quadratic Equations ka concept explain karo.”', bX + 215, bY + 68);

        // Assistant Explanation in Hindi
        if (sceneT > 6.0) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.strokeStyle = '#a7f3d0';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bX + 40, bY + 125, 820, 65, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#a7f3d0';
          ctx.font = 'bold 14px "Inter", sans-serif';
          ctx.fillText('CHALKTALK:', bX + 60, bY + 155);

          ctx.fillStyle = '#f1f5f9';
          ctx.font = '16px "Inter", sans-serif';
          ctx.fillText('Square hamesha positive hota hai, isliye curve dono taraf upar khulta hai.', bX + 160, bY + 155);
        }

        // Coordinate System
        const originX = bX + bW / 2 + 100;
        const originY = bY + bH - 140;

        ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(originX - 350, originY);
        ctx.lineTo(originX + 350, originY);
        ctx.moveTo(originX, originY);
        ctx.lineTo(originX, originY - 450);
        ctx.stroke();

        // Base parabola y = x² (muted blue)
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let px = -2.4; px <= 2.4; px += 0.05) {
          const py = px * px;
          const cx = originX + px * 90;
          const cy = originY - py * 75;
          if (px === -2.4) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        }
        ctx.stroke();

        // Comparison Parabola: y = 2x² (Glowing Amber)
        const amberP = Math.min(sceneT / 6, 1);
        const maxAmberX = 1.7 * easeInOutCubic(amberP);

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let px = -maxAmberX; px <= maxAmberX; px += 0.05) {
          const py = 2 * px * px;
          const cx = originX + px * 90;
          const cy = originY - py * 75;
          if (px === -maxAmberX) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        }
        ctx.stroke();

        // Comparison Labels
        ctx.fillStyle = '#60a5fa';
        ctx.font = 'bold 24px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('Original: y = x²', originX + 160, originY - 260);

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 28px monospace';
        ctx.fillText('Modified: y = 2x²', originX + 160, originY - 305);

        // Insight Box
        ctx.fillStyle = 'rgba(4, 120, 87, 0.8)';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bX + 50, originY - 200, 360, 110, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#a7f3d0';
        ctx.font = 'bold 15px "Inter", sans-serif';
        ctx.fillText('💡 Conceptual Insight:', bX + 70, originY - 170);

        ctx.fillStyle = '#ffffff';
        ctx.font = '14px "Inter", sans-serif';
        ctx.fillText('Coefficient badhane se curve', bX + 70, originY - 140);
        ctx.fillText('zyada steep (narrow) ho jata hai!', bX + 70, originY - 118);
      }

      // -------------------------------------------------------------
      // SCENE 5: Captivating Climax & Outro (t: 77.0 - 94.5s)
      // -------------------------------------------------------------
      else {
        const sceneT = t - 77.0;
        const p5 = Math.min(sceneT / 2, 1);
        ctx.globalAlpha = p5;

        // Big Cinematic Emblem
        const logoY = h / 2 - 60;

        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 22px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('A MULTILINGUAL VOICE-FIRST LEARNING CANVAS', w / 2, logoY - 70);

        // Grand Title
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 78px "Inter", sans-serif';
        ctx.fillText('🖍️ ChalkTalk', w / 2, logoY + 10);

        // Dynamic Pillars: Question -> Observe -> Visualize
        const pillarY = logoY + 110;
        const pillars = [
          { icon: '🗣️', title: 'Question', desc: 'In everyday Hindi & English' },
          { icon: '👁️', title: 'Observe', desc: 'Real-time deterministic curves' },
          { icon: '💡', title: 'Understand', desc: 'True conceptual mastery' },
        ];

        pillars.forEach((item, idx) => {
          const px = w / 2 - 320 + idx * 320;
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(px - 140, pillarY, 280, 120, 12);
          ctx.fill();
          ctx.stroke();

          ctx.font = '28px sans-serif';
          ctx.fillText(item.icon, px, pillarY + 42);

          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 18px "Inter", sans-serif';
          ctx.fillText(item.title, px, pillarY + 74);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '13px "Inter", sans-serif';
          ctx.fillText(item.desc, px, pillarY + 98);
        });

        // Captivating Punchline
        if (sceneT > 10.0) {
          ctx.fillStyle = '#fbbf24';
          ctx.font = 'italic bold 32px "Patrick Hand", "Chalkboard SE", cursive';
          ctx.fillText('“Don’t just memorize the equation, bring it to life.”', w / 2, h - 110);
        }
      }

      // -------------------------------------------------------------
      // Global Bottom Subtitle Banner (Synchronized with Audio)
      // -------------------------------------------------------------
      const activeSub = SUBTITLES.find((s) => t >= s.start && t < s.end);
      if (activeSub) {
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 600, h - 75, 1200, 48, 24);
        ctx.fill();

        ctx.fillStyle = activeSub.hindi ? '#fde047' : '#ffffff';
        ctx.font = '600 21px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(activeSub.text, w / 2, h - 51);
        ctx.restore();
      }

      ctx.restore();
    },
    []
  );

  // Play / Pause Animation Loop
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      renderFrame(audio.currentTime);
    };

    const onLoadedMetadata = () => {
      setDuration(audio.duration || 94.5);
      renderFrame(0);
    };

    const onEnded = () => {
      setIsPlaying(false);
      if (isRecording) {
        stopRecording();
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
    };
  }, [renderFrame, isRecording]);

  // Initial draw
  useEffect(() => {
    renderFrame(0);
  }, [renderFrame]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play();
      setIsPlaying(true);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Number(e.target.value);
    audio.currentTime = target;
    setCurrentTime(target);
    renderFrame(target);
  };

  // Video Export Handler (Records Canvas + Audio to MP4/WebM)
  const startRecording = () => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas || !audio) return;

    recordedChunksRef.current = [];
    audio.currentTime = 0;

    // Capture Canvas 60fps Stream
    const canvasStream = canvas.captureStream(60);

    // Capture Audio Stream
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const source = audioCtx.createMediaElementSource(audio);
    const dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);
    source.connect(audioCtx.destination);

    // Merge video + audio tracks
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ]);

    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';

    const recorder = new MediaRecorder(combinedStream, {
      mimeType: mime,
      videoBitsPerSecond: 8000000, // 8 Mbps high-quality 1080p
    });

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        recordedChunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ChalkTalk-Demo-Video.webm';
      a.click();
      setIsRecording(false);
    };

    mediaRecorderRef.current = recorder;
    recorder.start(1000);
    setIsRecording(true);
    audio.play();
    setIsPlaying(true);
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  return (
    <div
      style={{
        width: '100vw',
        minHeight: '100vh',
        backgroundColor: '#020408',
        color: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '1.5rem',
        boxSizing: 'border-box',
        fontFamily: "'Inter', sans-serif",
      }}
    >
      {/* Hidden Audio Player connected to public/demo-audio.m4a */}
      <audio ref={audioRef} src="/demo-audio.m4a" preload="auto" />

      {/* Top Header Bar */}
      <header
        style={{
          width: '100%',
          maxWidth: '1200px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            onClick={() => navigate('/')}
            style={{
              padding: '0.4rem 0.8rem',
              backgroundColor: '#1e293b',
              color: '#94a3b8',
              border: '1px solid #334155',
              borderRadius: '6px',
              cursor: 'pointer',
              fontSize: '0.85rem',
            }}
          >
            ← Back to App
          </button>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc' }}>
            🎬 ChalkTalk Demo Video Studio
          </h2>
          <span
            style={{
              backgroundColor: '#0369a1',
              color: '#bae6fd',
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '0.2rem 0.5rem',
              borderRadius: '9999px',
            }}
          >
            Recording (19) Synced · 1080p HD
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          {!isRecording ? (
            <button
              onClick={startRecording}
              style={{
                padding: '0.55rem 1.1rem',
                backgroundColor: '#dc2626',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                fontWeight: 600,
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              ⏺️ Export & Download Video (.webm)
            </button>
          ) : (
            <button
              onClick={stopRecording}
              style={{
                padding: '0.55rem 1.1rem',
                backgroundColor: '#b91c1c',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                fontWeight: 600,
                fontSize: '0.9rem',
                cursor: 'pointer',
              }}
            >
              ⏹️ Stop & Save Video
            </button>
          )}
        </div>
      </header>

      {/* Main 16:9 Video Canvas Viewport */}
      <div
        style={{
          width: '100%',
          maxWidth: '1200px',
          aspectRatio: '16 / 9',
          borderRadius: '12px',
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.8)',
          border: '2px solid #334155',
          backgroundColor: '#000',
          position: 'relative',
        }}
      >
        <canvas
          ref={canvasRef}
          width={1920}
          height={1080}
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
          }}
        />
      </div>

      {/* Video Playback & Scrub Bar Controls */}
      <div
        style={{
          width: '100%',
          maxWidth: '1200px',
          marginTop: '1rem',
          backgroundColor: '#0f172a',
          padding: '0.85rem 1.25rem',
          borderRadius: '8px',
          border: '1px solid #1e293b',
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <button
          onClick={togglePlay}
          style={{
            padding: '0.5rem 1rem',
            backgroundColor: isPlaying ? '#eab308' : '#0284c7',
            color: '#ffffff',
            border: 'none',
            borderRadius: '6px',
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: '0.9rem',
          }}
        >
          {isPlaying ? '⏸️ Pause' : '▶️ Play'}
        </button>

        <span style={{ fontSize: '0.85rem', color: '#94a3b8', minWidth: '70px' }}>
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>

        <input
          type="range"
          min="0"
          max={duration}
          step="0.1"
          value={currentTime}
          onChange={handleSeek}
          style={{
            flex: 1,
            cursor: 'pointer',
          }}
        />

        {isRecording && (
          <span
            style={{
              color: '#ef4444',
              fontSize: '0.85rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: '#ef4444',
                animation: 'pulse 1s infinite',
              }}
            />
            RECORDING LIVE...
          </span>
        )}
      </div>
    </div>
  );
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
