(() => {
  const socket = io();

  // DOM Elements - Landing
  const landingView = document.getElementById('landing-view');
  const appView = document.getElementById('app-view');
  const joinForm = document.getElementById('join-form');
  const displayNameInput = document.getElementById('display-name');
  const roomIdGroup = document.getElementById('room-id-group');
  const roomIdInput = document.getElementById('room-id-input');
  const directRoomBanner = document.getElementById('direct-room-banner');
  const directRoomCode = document.getElementById('direct-room-code');
  const createRoomBtn = document.getElementById('create-room-btn');
  const landingError = document.getElementById('landing-error');

  // DOM Elements - Header & Users
  const headerRoomId = document.getElementById('header-room-id');
  const usersPillBtn = document.getElementById('users-pill-btn');
  const usersPopover = document.getElementById('users-popover');
  const activeUsersCount = document.getElementById('active-users-count');
  const activeUsersList = document.getElementById('active-users-list');
  const copyInviteBtn = document.getElementById('copy-invite-btn');
  const copyInviteText = document.getElementById('copy-invite-text');

  // DOM Elements - Canvas & Toolbar
  const canvasStage = document.getElementById('canvas-stage');
  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const toolPenBtn = document.getElementById('tool-pen');
  const toolEraserBtn = document.getElementById('tool-eraser');
  const swatches = document.querySelectorAll('.swatch');
  const colorPicker = document.getElementById('color-picker');
  const brushSizeInput = document.getElementById('brush-size');
  const brushSizeVal = document.getElementById('brush-size-val');
  const btnUndo = document.getElementById('btn-undo');
  const btnClear = document.getElementById('btn-clear');
  const btnDownload = document.getElementById('btn-download');

  // DOM Elements - Chat
  const chatPanel = document.getElementById('chat-panel');
  const toggleChatBtn = document.getElementById('toggle-chat-btn');
  const closeChatBtn = document.getElementById('close-chat-btn');
  const chatUnreadBadge = document.getElementById('chat-unread-badge');
  const chatMessages = document.getElementById('chat-messages');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');

  // DOM Elements - Game & Call
  const openGameBtn = document.getElementById('open-game-btn');
  const gameModal = document.getElementById('game-modal');
  const closeGameModal = document.getElementById('close-game-modal');
  const gameRoundsSelect = document.getElementById('game-rounds');
  const gameTimeSelect = document.getElementById('game-time');
  const gamePlayerCount = document.getElementById('game-player-count');
  const gameModalError = document.getElementById('game-modal-error');
  const btnStartGame = document.getElementById('btn-start-game');

  const gameHud = document.getElementById('game-hud');
  const scoreA = document.getElementById('score-a');
  const scoreB = document.getElementById('score-b');
  const hudRound = document.getElementById('hud-round');
  const hudWord = document.getElementById('hud-word');
  const hudTimer = document.getElementById('hud-timer');
  const btnEndGame = document.getElementById('btn-end-game');

  const btnAudioCall = document.getElementById('btn-audio-call');
  const btnVideoCall = document.getElementById('btn-video-call');
  const callStrip = document.getElementById('call-strip');
  const callVideos = document.getElementById('call-videos');
  const btnToggleMic = document.getElementById('btn-toggle-mic');
  const btnToggleCam = document.getElementById('btn-toggle-cam');
  const btnLeaveCall = document.getElementById('btn-leave-call');

  // App State
  let currentRoomId = null;
  let currentUserName = '';
  let isDrawing = false;
  let currentStrokeId = null;
  let currentTool = 'pen';
  let currentColor = '#f8fafc';
  let currentSize = 4;
  let localStrokes = [];
  let unreadCount = 0;

  // Game & Call State
  let gameActive = false;
  let isMyTurnToDraw = true;
  let localStream = null;
  let inCall = false;
  const peers = new Map(); // peerId -> RTCPeerConnection
  const RTC_CONFIG = {
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  };

  // Check if opened directly via /room/<roomId>
  const pathMatch = window.location.pathname.match(/^\/room\/([a-zA-Z0-9_-]+)\/?$/);
  const directRoomId = pathMatch ? pathMatch[1] : null;

  if (directRoomId) {
    roomIdGroup.classList.add('hidden');
    createRoomBtn.classList.add('hidden');
    directRoomBanner.classList.remove('hidden');
    directRoomCode.textContent = directRoomId;
  }
  displayNameInput.focus();

  function generateRoomId() {
    return Math.random().toString(36).substring(2, 8);
  }

  function showLandingError(msg) {
    landingError.textContent = msg;
    landingError.classList.remove('hidden');
  }

  function joinRoom(roomId, name) {
    landingError.classList.add('hidden');
    currentRoomId = roomId;
    currentUserName = name;

    const targetUrl = `/room/${encodeURIComponent(roomId)}`;
    if (window.location.pathname !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }

    socket.emit('join-room', { roomId, name });
  }

  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = displayNameInput.value.trim();
    if (!name) {
      showLandingError('Please enter your display name.');
      return;
    }

    const roomId = directRoomId || roomIdInput.value.trim();
    if (!roomId) {
      showLandingError('Please enter a Room ID or create a new room.');
      return;
    }

    joinRoom(roomId, name);
  });

  createRoomBtn.addEventListener('click', () => {
    const name = displayNameInput.value.trim();
    if (!name) {
      showLandingError('Please enter your display name first.');
      displayNameInput.focus();
      return;
    }
    const newRoomId = generateRoomId();
    joinRoom(newRoomId, name);
  });

  // Header Actions
  usersPillBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    usersPopover.classList.toggle('hidden');
  });

  document.addEventListener('click', () => {
    usersPopover.classList.add('hidden');
  });

  copyInviteBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      copyInviteText.textContent = 'Copied!';
      setTimeout(() => {
        copyInviteText.textContent = 'Copy Invite Link';
      }, 2000);
    } catch {
      copyInviteText.textContent = 'Copy failed';
      setTimeout(() => {
        copyInviteText.textContent = 'Copy Invite Link';
      }, 2000);
    }
  });

  // Chat Toggle
  function toggleChat(forceOpen) {
    const isCollapsed = chatPanel.classList.contains('collapsed');
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : isCollapsed;

    if (shouldOpen) {
      chatPanel.classList.remove('collapsed');
      unreadCount = 0;
      chatUnreadBadge.classList.add('hidden');
      chatInput.focus();
    } else {
      chatPanel.classList.add('collapsed');
    }

    setTimeout(resizeCanvas, 260);
  }

  toggleChatBtn.addEventListener('click', () => toggleChat());
  closeChatBtn.addEventListener('click', () => toggleChat(false));

  // Canvas Sizing & Rendering
  function resizeCanvas() {
    const rect = canvasStage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redrawAllStrokes();
  }

  window.addEventListener('resize', resizeCanvas);

  function drawSegment(p1, p2, stroke) {
    const width = canvasStage.clientWidth;
    const height = canvasStage.clientHeight;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.size;

    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = stroke.color;
    }

    ctx.beginPath();
    ctx.moveTo(p1.x * width, p1.y * height);
    ctx.lineTo(p2.x * width, p2.y * height);
    ctx.stroke();
    ctx.restore();
  }

  function redrawAllStrokes() {
    const width = canvasStage.clientWidth;
    const height = canvasStage.clientHeight;
    ctx.clearRect(0, 0, width, height);

    for (const stroke of localStrokes) {
      if (!stroke.points || stroke.points.length === 0) continue;
      if (stroke.points.length === 1) {
        drawSegment(stroke.points[0], stroke.points[0], stroke);
      } else {
        for (let i = 1; i < stroke.points.length; i++) {
          drawSegment(stroke.points[i - 1], stroke.points[i], stroke);
        }
      }
    }
  }

  function getNormalizedPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)),
    };
  }

  function startDrawing(clientX, clientY) {
    if (gameActive && !isMyTurnToDraw) return;
    isDrawing = true;
    currentStrokeId = `${socket.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const point = getNormalizedPoint(clientX, clientY);

    const stroke = {
      id: currentStrokeId,
      userId: socket.id,
      tool: currentTool,
      color: currentColor,
      size: currentSize,
      points: [point],
    };

    localStrokes.push(stroke);
    drawSegment(point, point, stroke);

    socket.emit('draw-start', {
      strokeId: currentStrokeId,
      tool: currentTool,
      color: currentColor,
      size: currentSize,
      point,
    });
  }

  function continueDrawing(clientX, clientY) {
    if (!isDrawing || !currentStrokeId) return;
    const point = getNormalizedPoint(clientX, clientY);
    const stroke = localStrokes.find((s) => s.id === currentStrokeId);
    if (!stroke) return;

    const prevPoint = stroke.points[stroke.points.length - 1];
    stroke.points.push(point);
    drawSegment(prevPoint, point, stroke);

    socket.emit('draw-point', {
      strokeId: currentStrokeId,
      point,
    });
  }

  function stopDrawing() {
    isDrawing = false;
    currentStrokeId = null;
  }

  // Mouse Events
  canvas.addEventListener('mousedown', (e) => startDrawing(e.clientX, e.clientY));
  canvas.addEventListener('mousemove', (e) => continueDrawing(e.clientX, e.clientY));
  window.addEventListener('mouseup', stopDrawing);

  // Touch Events
  canvas.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      if (e.touches.length > 0) {
        startDrawing(e.touches[0].clientX, e.touches[0].clientY);
      }
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      if (e.touches.length > 0) {
        continueDrawing(e.touches[0].clientX, e.touches[0].clientY);
      }
    },
    { passive: false }
  );

  canvas.addEventListener('touchend', stopDrawing);
  canvas.addEventListener('touchcancel', stopDrawing);

  // Toolbar Controls
  toolPenBtn.addEventListener('click', () => {
    currentTool = 'pen';
    toolPenBtn.classList.add('active');
    toolEraserBtn.classList.remove('active');
  });

  toolEraserBtn.addEventListener('click', () => {
    currentTool = 'eraser';
    toolEraserBtn.classList.add('active');
    toolPenBtn.classList.remove('active');
  });

  swatches.forEach((swatch) => {
    swatch.addEventListener('click', () => {
      swatches.forEach((s) => s.classList.remove('active'));
      swatch.classList.add('active');
      currentColor = swatch.dataset.color;
      colorPicker.value = currentColor;
      if (currentTool === 'eraser') {
        toolPenBtn.click();
      }
    });
  });

  colorPicker.addEventListener('input', (e) => {
    currentColor = e.target.value;
    swatches.forEach((s) => s.classList.remove('active'));
    if (currentTool === 'eraser') {
      toolPenBtn.click();
    }
  });

  brushSizeInput.addEventListener('input', (e) => {
    currentSize = Number(e.target.value);
    brushSizeVal.textContent = `${currentSize}px`;
  });

  btnUndo.addEventListener('click', () => {
    socket.emit('undo');
  });

  btnClear.addEventListener('click', () => {
    socket.emit('clear-canvas');
  });

  btnDownload.addEventListener('click', () => {
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const exportCtx = exportCanvas.getContext('2d');

    exportCtx.fillStyle = '#0f172a';
    exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    exportCtx.drawImage(canvas, 0, 0);

    const link = document.createElement('a');
    link.download = `syncboard-${currentRoomId || 'whiteboard'}.png`;
    link.href = exportCanvas.toDataURL('image/png');
    link.click();
  });

  // Chat Helpers
  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function appendSystemMessage(text) {
    const div = document.createElement('div');
    div.className = 'system-msg';
    div.textContent = text;
    chatMessages.appendChild(div);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function appendChatMessage({ senderId, sender, text, timestamp }) {
    const isSelf = senderId === socket.id;
    const wrapper = document.createElement('div');
    wrapper.className = `chat-msg ${isSelf ? 'self' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'chat-meta';

    const senderSpan = document.createElement('span');
    senderSpan.className = 'chat-sender';
    senderSpan.textContent = isSelf ? 'You' : sender;

    const timeSpan = document.createElement('span');
    timeSpan.textContent = formatTime(timestamp);

    meta.appendChild(senderSpan);
    meta.appendChild(timeSpan);

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = text;

    wrapper.appendChild(meta);
    wrapper.appendChild(bubble);
    chatMessages.appendChild(wrapper);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    if (chatPanel.classList.contains('collapsed') && !isSelf) {
      unreadCount += 1;
      chatUnreadBadge.textContent = unreadCount;
      chatUnreadBadge.classList.remove('hidden');
    }
  }

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    socket.emit('chat-message', { text });
    chatInput.value = '';
  });

  function updateUsersList(users) {
    activeUsersCount.textContent = users.length;
    if (gamePlayerCount) {
      gamePlayerCount.textContent = `Players in room: ${users.length} (min 2 required)`;
    }
    activeUsersList.innerHTML = '';
    users.forEach((u) => {
      const li = document.createElement('li');
      li.textContent = u.id === socket.id ? `${u.name} (You)` : u.name;
      activeUsersList.appendChild(li);
    });
  }

  // Socket Listeners
  socket.on('room-joined', ({ roomId, strokes, users }) => {
    landingView.classList.add('hidden');
    appView.classList.remove('hidden');
    headerRoomId.textContent = roomId;

    localStrokes = strokes || [];
    updateUsersList(users || []);
    resizeCanvas();
    appendSystemMessage(`You joined room "${roomId}"`);
  });

  socket.on('user-joined', ({ user, users }) => {
    updateUsersList(users);
    appendSystemMessage(`${user.name} joined the room`);
  });

  socket.on('user-left', ({ user, users }) => {
    updateUsersList(users);
    appendSystemMessage(`${user.name} left the room`);
  });

  socket.on('draw-start', (stroke) => {
    localStrokes.push(stroke);
    if (stroke.points && stroke.points.length > 0) {
      drawSegment(stroke.points[0], stroke.points[0], stroke);
    }
  });

  socket.on('draw-point', ({ strokeId, point }) => {
    const stroke = localStrokes.find((s) => s.id === strokeId);
    if (!stroke) return;
    const prevPoint = stroke.points[stroke.points.length - 1];
    stroke.points.push(point);
    if (prevPoint) {
      drawSegment(prevPoint, point, stroke);
    }
  });

  socket.on('canvas-sync', ({ strokes }) => {
    localStrokes = strokes || [];
    redrawAllStrokes();
  });

  socket.on('canvas-cleared', () => {
    localStrokes = [];
    redrawAllStrokes();
    appendSystemMessage('Canvas was cleared');
  });

  socket.on('chat-message', (msg) => {
    appendChatMessage(msg);
  });

  // --- Draw & Guess Team Game ---
  openGameBtn.addEventListener('click', () => {
    gameModalError.classList.add('hidden');
    gameModal.classList.remove('hidden');
  });

  closeGameModal.addEventListener('click', () => {
    gameModal.classList.add('hidden');
  });

  btnStartGame.addEventListener('click', () => {
    gameModalError.classList.add('hidden');
    socket.emit('start-game', {
      maxRounds: Number(gameRoundsSelect.value),
      turnTime: Number(gameTimeSelect.value),
    });
  });

  btnEndGame.addEventListener('click', () => {
    socket.emit('end-game');
  });

  socket.on('game-error', ({ message }) => {
    gameModalError.textContent = message;
    gameModalError.classList.remove('hidden');
  });

  socket.on('game-started', ({ teams }) => {
    gameModal.classList.add('hidden');
    gameActive = true;
    gameHud.classList.remove('hidden');
    const teamANames = teams.A.map((u) => u.name).join(', ');
    const teamBNames = teams.B.map((u) => u.name).join(', ');
    appendSystemMessage(`🎮 Game Started! Team A (${teamANames}) vs Team B (${teamBNames})`);
  });

  socket.on('game-turn', ({ round, maxRounds, currentTeam, drawerId, drawerName, word, wordLength, timeLeft, scores }) => {
    gameActive = true;
    isMyTurnToDraw = drawerId === socket.id;
    scoreA.textContent = scores.A;
    scoreB.textContent = scores.B;
    hudRound.textContent = `R${round}/${maxRounds} • Team ${currentTeam}`;
    hudTimer.textContent = `${timeLeft}s`;

    if (isMyTurnToDraw && word) {
      hudWord.textContent = `DRAW: ${word.toUpperCase()}`;
      appendSystemMessage(`✏️ Your turn to draw! Word: "${word}"`);
    } else {
      hudWord.textContent = `${'_ '.repeat(wordLength).trim()} (${wordLength})`;
      appendSystemMessage(`🎨 ${drawerName} (Team ${currentTeam}) is drawing! Type your guess in chat.`);
    }
  });

  socket.on('game-tick', ({ timeLeft }) => {
    hudTimer.textContent = `${timeLeft}s`;
  });

  socket.on('game-correct-guess', ({ guesser, guesserTeam, word, scores }) => {
    scoreA.textContent = scores.A;
    scoreB.textContent = scores.B;
    hudWord.textContent = word.toUpperCase();
    appendSystemMessage(`🎉 ${guesser} (Team ${guesserTeam}) guessed "${word}"! (+10 pts)`);
  });

  socket.on('game-time-up', ({ word }) => {
    hudWord.textContent = word.toUpperCase();
    appendSystemMessage(`⏰ Time's up! The word was "${word}".`);
  });

  socket.on('game-ended', ({ scores, reason }) => {
    gameActive = false;
    isMyTurnToDraw = true;
    gameHud.classList.add('hidden');
    const winner = scores.A === scores.B ? 'Tie!' : scores.A > scores.B ? 'Team A Wins!' : 'Team B Wins!';
    appendSystemMessage(`🏁 ${reason} — Final: Team A ${scores.A} : ${scores.B} Team B (${winner})`);
  });

  // --- WebRTC Audio & Video Calling ---
  function addVideoTile(id, label, stream, isLocal = false) {
    let tile = document.getElementById(`video-tile-${id}`);
    if (!tile) {
      tile = document.createElement('div');
      tile.id = `video-tile-${id}`;
      tile.className = 'video-tile';

      const video = document.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      if (isLocal) video.muted = true;

      const lbl = document.createElement('span');
      lbl.className = 'video-label';
      lbl.textContent = label;

      tile.appendChild(video);
      tile.appendChild(lbl);
      callVideos.appendChild(tile);
    }
    const videoEl = tile.querySelector('video');
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
  }

  function removeVideoTile(id) {
    const tile = document.getElementById(`video-tile-${id}`);
    if (tile) tile.remove();
  }

  function createPeerConnection(peerId, peerName) {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    peers.set(peerId, pc);

    if (localStream) {
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket.emit('webrtc-ice-candidate', { to: peerId, candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      if (e.streams && e.streams[0]) {
        addVideoTile(peerId, peerName, e.streams[0], false);
      }
    };

    return pc;
  }

  async function joinCall(withVideo) {
    if (inCall) return;
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo,
      });
      inCall = true;
      callStrip.classList.remove('hidden');
      btnAudioCall.classList.add('in-call');
      btnVideoCall.classList.add('in-call');
      btnToggleMic.classList.add('active');
      btnToggleCam.classList.toggle('active', withVideo);

      addVideoTile('local', `${currentUserName} (You)`, localStream, true);
      socket.emit('call-join', { video: withVideo });
    } catch (err) {
      appendSystemMessage('⚠️ Could not access microphone/camera. Check browser permissions.');
    }
  }

  function leaveCall() {
    if (!inCall) return;
    inCall = false;
    socket.emit('call-leave');

    peers.forEach((pc) => pc.close());
    peers.clear();

    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }

    callVideos.innerHTML = '';
    callStrip.classList.add('hidden');
    btnAudioCall.classList.remove('in-call');
    btnVideoCall.classList.remove('in-call');
  }

  btnAudioCall.addEventListener('click', () => (inCall ? leaveCall() : joinCall(false)));
  btnVideoCall.addEventListener('click', () => (inCall ? leaveCall() : joinCall(true)));
  btnLeaveCall.addEventListener('click', leaveCall);

  btnToggleMic.addEventListener('click', () => {
    if (!localStream) return;
    const audioTrack = localStream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled;
      btnToggleMic.classList.toggle('active', audioTrack.enabled);
    }
  });

  btnToggleCam.addEventListener('click', () => {
    if (!localStream) return;
    const videoTrack = localStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = !videoTrack.enabled;
      btnToggleCam.classList.toggle('active', videoTrack.enabled);
    }
  });

  socket.on('call-user-joined', async ({ userId, name }) => {
    if (!inCall) return;
    const pc = createPeerConnection(userId, name);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('webrtc-offer', { to: userId, offer });
  });

  socket.on('webrtc-offer', async ({ from, name, offer }) => {
    if (!inCall) return;
    const pc = createPeerConnection(from, name);
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('webrtc-answer', { to: from, answer });
  });

  socket.on('webrtc-answer', async ({ from, answer }) => {
    const pc = peers.get(from);
    if (pc) {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
    }
  });

  socket.on('webrtc-ice-candidate', async ({ from, candidate }) => {
    const pc = peers.get(from);
    if (pc && candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    }
  });

  socket.on('call-user-left', ({ userId }) => {
    const pc = peers.get(userId);
    if (pc) {
      pc.close();
      peers.delete(userId);
    }
    removeVideoTile(userId);
  });
})();
