const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/room/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const WORD_BANK = [
  'elephant', 'guitar', 'pizza', 'rocket', 'rainbow', 'bicycle', 'penguin',
  'volcano', 'camera', 'castle', 'butterfly', 'lighthouse', 'astronaut',
  'sandwich', 'umbrella', 'dolphin', 'pyramid', 'headphones', 'cactus',
  'airplane', 'snowman', 'treasure', 'waterfall', 'octopus', 'skateboard',
  'telescope', 'campfire', 'pineapple', 'helicopter', 'mermaid', 'robot',
  'sunglasses', 'backpack', 'fireworks', 'diamond', 'mushroom', 'balloon',
  'surfboard', 'microscope', 'crocodile', 'windmill', 'chocolate', 'unicorn',
  'compass', 'kangaroo', 'submarine', 'popcorn', 'headphones', 'cricket',
  'mountain', 'laptop', 'football', 'giraffe', 'lantern', 'treasure'
];

// roomId -> { strokes: [], users: Map<socketId, { id, name }>, game: {...} }
const rooms = new Map();

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      strokes: [],
      users: new Map(),
      game: {
        active: false,
        round: 1,
        maxRounds: 3,
        turnTime: 60,
        timeLeft: 60,
        timer: null,
        teams: { A: [], B: [] },
        scores: { A: 0, B: 0 },
        currentTeam: 'A',
        drawerIndex: { A: 0, B: 0 },
        drawerId: null,
        word: '',
        guessed: false,
      },
    });
  }
  return rooms.get(roomId);
}

function pickRandomWord() {
  return WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)];
}

function stopGameTimer(room) {
  if (room.game.timer) {
    clearInterval(room.game.timer);
    room.game.timer = null;
  }
}

function endGame(roomId, reason = 'Game ended') {
  const room = rooms.get(roomId);
  if (!room || !room.game.active) return;

  stopGameTimer(room);
  room.game.active = false;
  io.to(roomId).emit('game-ended', {
    scores: room.game.scores,
    reason,
  });
}

function startNextTurn(roomId) {
  const room = rooms.get(roomId);
  if (!room || !room.game.active) return;

  stopGameTimer(room);

  // Filter out disconnected users from teams
  room.game.teams.A = room.game.teams.A.filter((id) => room.users.has(id));
  room.game.teams.B = room.game.teams.B.filter((id) => room.users.has(id));

  if (room.game.teams.A.length === 0 || room.game.teams.B.length === 0) {
    endGame(roomId, 'Not enough players in both teams');
    return;
  }

  // Clear canvas for the new turn
  room.strokes = [];
  io.to(roomId).emit('canvas-cleared');

  const teamKey = room.game.currentTeam;
  const teamMembers = room.game.teams[teamKey];
  const idx = room.game.drawerIndex[teamKey] % teamMembers.length;
  const drawerId = teamMembers[idx];
  room.game.drawerIndex[teamKey] = idx + 1;

  const drawerUser = room.users.get(drawerId);
  room.game.drawerId = drawerId;
  room.game.word = pickRandomWord();
  room.game.guessed = false;
  room.game.timeLeft = room.game.turnTime;

  const basePayload = {
    round: room.game.round,
    maxRounds: room.game.maxRounds,
    currentTeam: teamKey,
    drawerId,
    drawerName: drawerUser ? drawerUser.name : 'Player',
    timeLeft: room.game.timeLeft,
    scores: room.game.scores,
    teams: {
      A: room.game.teams.A.map((id) => room.users.get(id)).filter(Boolean),
      B: room.game.teams.B.map((id) => room.users.get(id)).filter(Boolean),
    },
  };

  // Send word only to drawer; send word length hint to others
  for (const [uid] of room.users) {
    io.to(uid).emit('game-turn', {
      ...basePayload,
      word: uid === drawerId ? room.game.word : null,
      wordLength: room.game.word.length,
    });
  }

  room.game.timer = setInterval(() => {
    if (!room.game.active) {
      stopGameTimer(room);
      return;
    }
    room.game.timeLeft -= 1;
    io.to(roomId).emit('game-tick', { timeLeft: room.game.timeLeft });

    if (room.game.timeLeft <= 0) {
      stopGameTimer(room);
      io.to(roomId).emit('game-time-up', { word: room.game.word });
      advanceTurnState(roomId);
    }
  }, 1000);
}

function advanceTurnState(roomId) {
  const room = rooms.get(roomId);
  if (!room || !room.game.active) return;

  setTimeout(() => {
    if (!room.game.active) return;
    if (room.game.currentTeam === 'A') {
      room.game.currentTeam = 'B';
    } else {
      room.game.currentTeam = 'A';
      room.game.round += 1;
    }

    if (room.game.round > room.game.maxRounds) {
      endGame(roomId, 'All rounds completed!');
    } else {
      startNextTurn(roomId);
    }
  }, 2500);
}

io.on('connection', (socket) => {
  let currentRoomId = null;

  socket.on('join-room', ({ roomId, name }) => {
    if (!roomId || !name) return;

    const cleanRoomId = String(roomId).trim();
    const cleanName = String(name).trim().slice(0, 32) || 'Anonymous';

    currentRoomId = cleanRoomId;
    socket.join(cleanRoomId);

    const room = getOrCreateRoom(cleanRoomId);
    const user = { id: socket.id, name: cleanName };
    room.users.set(socket.id, user);

    // If game is active, assign new joiner to smaller team
    if (room.game.active) {
      if (room.game.teams.A.length <= room.game.teams.B.length) {
        room.game.teams.A.push(socket.id);
      } else {
        room.game.teams.B.push(socket.id);
      }
    }

    const usersList = Array.from(room.users.values());

    socket.emit('room-joined', {
      roomId: cleanRoomId,
      strokes: room.strokes,
      users: usersList,
      gameActive: room.game.active,
    });

    socket.to(cleanRoomId).emit('user-joined', {
      user,
      users: usersList,
      timestamp: Date.now(),
    });
  });

  // Drawing Events
  socket.on('draw-start', (data) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const stroke = {
      id: data.strokeId,
      userId: socket.id,
      tool: data.tool === 'eraser' ? 'eraser' : 'pen',
      color: data.color || '#ffffff',
      size: Number(data.size) || 4,
      points: [data.point],
    };

    room.strokes.push(stroke);
    socket.to(currentRoomId).emit('draw-start', stroke);
  });

  socket.on('draw-point', ({ strokeId, point }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const stroke = room.strokes.find((s) => s.id === strokeId);
    if (stroke) {
      stroke.points.push(point);
    }

    socket.to(currentRoomId).emit('draw-point', { strokeId, point });
  });

  socket.on('undo', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    for (let i = room.strokes.length - 1; i >= 0; i--) {
      if (room.strokes[i].userId === socket.id) {
        room.strokes.splice(i, 1);
        io.to(currentRoomId).emit('canvas-sync', { strokes: room.strokes });
        break;
      }
    }
  });

  socket.on('clear-canvas', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    room.strokes = [];
    io.to(currentRoomId).emit('canvas-cleared');
  });

  // Chat & Game Guess Detection
  socket.on('chat-message', ({ text }) => {
    if (!currentRoomId || !text) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const user = room.users.get(socket.id);
    if (!user) return;

    const cleanText = String(text).trim().slice(0, 1000);
    if (!cleanText) return;

    // Check if this is a correct guess during an active game
    if (
      room.game.active &&
      !room.game.guessed &&
      socket.id !== room.game.drawerId &&
      cleanText.toLowerCase() === room.game.word.toLowerCase()
    ) {
      room.game.guessed = true;
      stopGameTimer(room);

      const guesserTeam = room.game.teams.A.includes(socket.id) ? 'A' : 'B';
      room.game.scores[guesserTeam] += 10;

      io.to(currentRoomId).emit('game-correct-guess', {
        guesser: user.name,
        guesserTeam,
        word: room.game.word,
        scores: room.game.scores,
      });

      advanceTurnState(currentRoomId);
      return;
    }

    io.to(currentRoomId).emit('chat-message', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: socket.id,
      sender: user.name,
      text: cleanText,
      timestamp: Date.now(),
    });
  });

  // Game Events
  socket.on('start-game', ({ maxRounds = 3, turnTime = 60 } = {}) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const userIds = Array.from(room.users.keys());
    if (userIds.length < 2) {
      socket.emit('game-error', { message: 'Need at least 2 players in the room to start a team game.' });
      return;
    }

    // Shuffle players and split into Team A & Team B
    const shuffled = [...userIds].sort(() => Math.random() - 0.5);
    const mid = Math.ceil(shuffled.length / 2);

    room.game.active = true;
    room.game.round = 1;
    room.game.maxRounds = Math.min(10, Math.max(1, Number(maxRounds) || 3));
    room.game.turnTime = Math.min(120, Math.max(20, Number(turnTime) || 60));
    room.game.teams = {
      A: shuffled.slice(0, mid),
      B: shuffled.slice(mid),
    };
    room.game.scores = { A: 0, B: 0 };
    room.game.currentTeam = 'A';
    room.game.drawerIndex = { A: 0, B: 0 };

    io.to(currentRoomId).emit('game-started', {
      teams: {
        A: room.game.teams.A.map((id) => room.users.get(id)).filter(Boolean),
        B: room.game.teams.B.map((id) => room.users.get(id)).filter(Boolean),
      },
    });

    startNextTurn(currentRoomId);
  });

  socket.on('end-game', () => {
    if (!currentRoomId) return;
    endGame(currentRoomId, 'Game ended by a player');
  });

  // WebRTC Signaling Events
  socket.on('call-join', ({ video }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;
    const user = room.users.get(socket.id);
    if (!user) return;

    socket.to(currentRoomId).emit('call-user-joined', {
      userId: socket.id,
      name: user.name,
      video: Boolean(video),
    });
  });

  socket.on('call-leave', () => {
    if (!currentRoomId) return;
    socket.to(currentRoomId).emit('call-user-left', {
      userId: socket.id,
    });
  });

  socket.on('webrtc-offer', ({ to, offer, video }) => {
    if (!currentRoomId || !to) return;
    const room = rooms.get(currentRoomId);
    const user = room ? room.users.get(socket.id) : null;
    io.to(to).emit('webrtc-offer', {
      from: socket.id,
      name: user ? user.name : 'Peer',
      offer,
      video: Boolean(video),
    });
  });

  socket.on('webrtc-answer', ({ to, answer }) => {
    if (!currentRoomId || !to) return;
    io.to(to).emit('webrtc-answer', {
      from: socket.id,
      answer,
    });
  });

  socket.on('webrtc-ice-candidate', ({ to, candidate }) => {
    if (!currentRoomId || !to) return;
    io.to(to).emit('webrtc-ice-candidate', {
      from: socket.id,
      candidate,
    });
  });

  socket.on('disconnect', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const user = room.users.get(socket.id);
    room.users.delete(socket.id);

    socket.to(currentRoomId).emit('call-user-left', { userId: socket.id });

    if (user) {
      io.to(currentRoomId).emit('user-left', {
        user,
        users: Array.from(room.users.values()),
        timestamp: Date.now(),
      });
    }

    if (room.game.active && room.game.drawerId === socket.id) {
      stopGameTimer(room);
      advanceTurnState(currentRoomId);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
