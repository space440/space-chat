const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

// Настройка CORS, чтобы друзья могли подключаться с любых устройств
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

app.use(cors());

// Хранилище данных (пока в оперативной памяти)
let users = {}; 
let friendsList = []; // Массив пар { u1, u2 }

io.on('connection', (socket) => {
    console.log(`Подключился: ${socket.id}`);

    // Регистрация или обновление имени
    socket.on('register_name', (name) => {
        if (!users[socket.id]) {
            users[socket.id] = { 
                id: socket.id, 
                avatar: 'https://cdn-icons-png.flaticon.com/512/149/149071.png' 
            };
        }
        users[socket.id].name = name;
        updateFriends(socket.id);
    });

    // Смена аватарки
    socket.on('set_avatar', (url) => {
        if (users[socket.id]) {
            users[socket.id].avatar = url;
            socket.emit('avatar_updated', url);
            updateFriends(socket.id); // Обновляем инфо у друзей
        }
    });

    // Установка уникального ID (vlad, boss и т.д.)
    socket.on('set_custom_id', (newId) => {
        const isTaken = Object.values(users).some(u => u.customId === newId && u.id !== socket.id);
        if (isTaken) {
            socket.emit('id_error', 'Этот ID уже занят! ❌');
        } else {
            if (!users[socket.id]) users[socket.id] = { id: socket.id };
            users[socket.id].customId = newId;
            socket.emit('id_success', newId);
        }
    });

    // Поиск пользователя по ID
    socket.on('find_by_custom_id', (sid) => {
        const target = Object.values(users).find(u => u.customId === sid);
        socket.emit('search_result', target || null);
    });

    // Отправка заявки в друзья
    socket.on('send_friend_request', (toId) => {
        if (users[socket.id] && users[toId]) {
            io.to(toId).emit('new_request', { 
                fromId: socket.id, 
                fromName: users[socket.id].name 
            });
        }
    });

    // Принятие заявки
    socket.on('accept_request', (fromId) => {
        // Проверяем, не друзья ли они уже
        const alreadyFriends = friendsList.some(f => 
            (f.u1 === fromId && f.u2 === socket.id) || (f.u1 === socket.id && f.u2 === fromId)
        );

        if (!alreadyFriends) {
            friendsList.push({ u1: fromId, u2: socket.id });
            // Обновляем списки у обоих
            updateFriends(fromId);
            updateFriends(socket.id);
        }
    });

    // Функция для рассылки списка друзей
    function updateFriends(sid) {
        const myFriends = friendsList
            .filter(f => f.u1 === sid || f.u2 === sid)
            .map(f => {
                const friendId = f.u1 === sid ? f.u2 : f.u1;
                return users[friendId];
            })
            .filter(u => u !== undefined); // Убираем тех, кто вышел
        
        io.to(sid).emit('update_friends_list', myFriends);
    }

    // Общий чат
    socket.on('send_message', (data) => {
        io.emit('receive_message', data);
    });

    // Личные сообщения (Личка) + Файлы
    socket.on('private_message', (data) => {
        // data: { to, text, fromName, file, fileName }
        io.to(data.to).emit('receive_private', data);
        socket.emit('receive_private', { ...data, fromName: 'Вы' });
    });

    // Отключение пользователя
    socket.on('disconnect', () => {
        console.log(`Отключился: ${socket.id}`);
        // В реальном приложении здесь лучше не удалять сразу, 
        // чтобы статус "был в сети" сохранялся, но для начала — удаляем.
        delete users[socket.id];
    });
});

// Автоматический выбор порта: 5000 для дома или порт от хостинга
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
console.log(`🚀  Сервер SpAce запущен на порту ${PORT}`);
});