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
})();
