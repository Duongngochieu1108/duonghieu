const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'bookings.json');
const USERS_FILE = path.join(__dirname, 'users.json');
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000;
const sessions = new Map();

// Cho phép server đọc dữ liệu JSON từ Frontend gửi lên
app.use(express.json());
// Phục vụ các file giao diện trong thư mục 'public'
app.use(express.static(path.join(__dirname, 'public')));

// Hàm đọc dữ liệu từ file bookings.json
function readBookings() {
  if (!fs.existsSync(DATA_FILE)) {
    const sample = [
      {
        id: 1700000001,
        customerName: 'Nguyễn Minh Anh',
        phone: '0912345678',
        space: 'Góc Koi Nhật Bản',
        date: '2026-12-26',
        time: '14:00',
        guests: 4,
        status: 'Đã duyệt',
        note: 'Chụp ảnh lookbook, cần ánh sáng tự nhiên'
      }
    ];
    fs.writeFileSync(DATA_FILE, JSON.stringify(sample, null, 2), 'utf-8');
    return sample;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
}

// Hàm ghi dữ liệu vào file
function writeBookings(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

function readUsers() {
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, '[]', 'utf-8');
    return [];
  }
  return JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
}

function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) return reject(error);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password, storedHash) {
  const [salt, hash] = storedHash.split(':');
  if (!salt || !hash) return Promise.resolve(false);

  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) return reject(error);
      const expected = Buffer.from(hash, 'hex');
      resolve(expected.length === derivedKey.length && crypto.timingSafeEqual(expected, derivedKey));
    });
  });
}

function getSessionToken(req) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.split(';').map(item => item.trim()).find(item => item.startsWith('session='));
  return match ? decodeURIComponent(match.slice('session='.length)) : null;
}

function getSession(req) {
  const token = getSessionToken(req);
  const session = token ? sessions.get(token) : null;
  if (!session || session.expiresAt <= Date.now()) {
    if (token) sessions.delete(token);
    return null;
  }
  return session;
}

function requireAuth(req, res, next) {
  const session = getSession(req);
  if (!session) return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
  req.user = session.user;
  next();
}

function setSessionCookie(res, token) {
  res.cookie('session', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DURATION_MS
  });
}

// API đăng ký tài khoản
app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
  }

  try {
    const users = readUsers();
    if (users.some(user => user.email === email)) {
      return res.status(409).json({ error: 'Email này đã được đăng ký.' });
    }

    const passwordHash = await hashPassword(password);
    const user = {
      id: Date.now(),
      name,
      email,
      passwordHash,
      createdAt: new Date().toISOString()
    };
    users.push(user);
    writeUsers(users);

    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { user: { id: user.id, name: user.name, email: user.email }, expiresAt: Date.now() + SESSION_DURATION_MS });
    setSessionCookie(res, token);
    res.status(201).json({ user: { id: user.id, name: user.name, email: user.email } });
  } catch (error) {
    console.error('Không thể đăng ký tài khoản:', error);
    res.status(500).json({ error: 'Không thể tạo tài khoản lúc này.' });
  }
});

// API đăng nhập
app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Vui lòng nhập email và mật khẩu.' });
  }

  try {
    const user = readUsers().find(item => item.email === email);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Email hoặc mật khẩu không đúng.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, {
      user: { id: user.id, name: user.name, email: user.email },
      expiresAt: Date.now() + SESSION_DURATION_MS
    });
    setSessionCookie(res, token);
    res.json({ user: { id: user.id, name: user.name, email: user.email } });
  } catch (error) {
    console.error('Không thể đăng nhập:', error);
    res.status(500).json({ error: 'Không thể đăng nhập lúc này.' });
  }
});

// API kiểm tra trạng thái đăng nhập
app.get('/api/auth/me', (req, res) => {
  const session = getSession(req);
  res.json({ user: session ? session.user : null });
});

// API đăng xuất
app.post('/api/auth/logout', (req, res) => {
  const token = getSessionToken(req);
  if (token) sessions.delete(token);
  res.clearCookie('session');
  res.json({ message: 'Đã đăng xuất.' });
});

// 1. API: Lấy danh sách toàn bộ lịch đặt
app.get('/api/bookings', requireAuth, (req, res) => {
  res.json(readBookings());
});

// 2. API: Tạo lịch đặt mới
app.post('/api/bookings', (req, res) => {
  const { customerName, phone, space, date, time, guests, note } = req.body;
  if (!customerName || !phone || !date || !time) {
    return res.status(400).json({ error: 'Vui lòng điền đầy đủ thông tin bắt buộc!' });
  }

  const bookings = readBookings();
  const newBooking = {
    id: Date.now(),
    customerName,
    phone,
    space: space || 'Khu vực chung',
    date,
    time,
    guests: Number(guests) || 2,
    status: 'Chờ duyệt',
    note: note || ''
  };

  bookings.unshift(newBooking);
  writeBookings(bookings);
  res.status(201).json(newBooking);
});

// 3. API: Cập nhật trạng thái đơn (Duyệt / Hủy)
app.patch('/api/bookings/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  const bookings = readBookings();
  const item = bookings.find(b => b.id === id);

  if (!item) return res.status(404).json({ error: 'Không tìm thấy đơn đặt lịch' });

  item.status = status;
  writeBookings(bookings);
  res.json(item);
});

// 4. API: Xóa đơn đặt lịch
app.delete('/api/bookings/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  let bookings = readBookings();
  const initialLength = bookings.length;
  bookings = bookings.filter(b => b.id !== id);

  if (bookings.length === initialLength) {
    return res.status(404).json({ error: 'Không tìm thấy đơn cần xóa' });
  }

  writeBookings(bookings);
  res.json({ message: 'Đã xóa thành công' });
});

app.listen(PORT, () => {
  console.log(`Hệ thống đặt lịch đang chạy tại http://localhost:${PORT}`);
});