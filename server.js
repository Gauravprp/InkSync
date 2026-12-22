const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Serve static files from /public
app.use(express.static(path.join(__dirname, 'public')));

// Serve index.html for direct /room/:roomId links
app.get('/room/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// In-memory room state: roomId -> { strokes: [], users: Map<socketId, { id, name }> }
const rooms = new Map();

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      strokes: [],
      users: new Map(),
    });
  }
  return rooms.get(roomId);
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

    const usersList = Array.from(room.users.values());

    // Send existing stroke history and user list to the newly joined user
    socket.emit('room-joined', {
      roomId: cleanRoomId,
      strokes: room.strokes,
      users: usersList,
    });

    // Notify others in the room
    socket.to(cleanRoomId).emit('user-joined', {
      user,
      users: usersList,
      timestamp: Date.now(),
    });
  });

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

    // Remove the most recent stroke created by this user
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

  socket.on('chat-message', ({ text }) => {
    if (!currentRoomId || !text) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const user = room.users.get(socket.id);
    if (!user) return;

    const cleanText = String(text).trim().slice(0, 1000);
    if (!cleanText) return;

    io.to(currentRoomId).emit('chat-message', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: socket.id,
      sender: user.name,
      text: cleanText,
      timestamp: Date.now(),
    });
  });

  socket.on('disconnect', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const user = room.users.get(socket.id);
    room.users.delete(socket.id);

    if (user) {
      io.to(currentRoomId).emit('user-left', {
        user,
        users: Array.from(room.users.values()),
        timestamp: Date.now(),
      });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
