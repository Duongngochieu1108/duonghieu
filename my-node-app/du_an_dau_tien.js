const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'bookings.json');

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

// 1. API: Lấy danh sách toàn bộ lịch đặt
app.get('/api/bookings', (req, res) => {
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
app.patch('/api/bookings/:id', (req, res) => {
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
app.delete('/api/bookings/:id', (req, res) => {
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