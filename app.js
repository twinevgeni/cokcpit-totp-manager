import cockpit from "cockpit";

// Получаем элементы
const generateTotpBtn = document.getElementById("generate-totp-btn");
const qrCanvas = document.getElementById("qrcode");
const secretBlock = document.getElementById("secret");
const userNameElement = document.getElementById("user-name");

let currentUser = "";  // Этот параметр будет передан из Cockpit API

// Слушатель события
generateTotpBtn.addEventListener("click", generateTotp);

// Получаем список пользователей с Cockpit API
async function loadUserData() {
    const data = await cockpit.spawn(["whoami"]);
    currentUser = data.trim();
    userNameElement.innerText = currentUser;  // Отображаем имя пользователя
}

// Генерация QR и секрета
async function generateTotp() {
    await ensureTotp(currentUser);  // Убедиться, что TOTP настроен
    const secret = await getSecret(currentUser);  // Получить секрет
    const uri = buildUri(currentUser, secret);  // Сгенерировать URI для TOTP

    secretBlock.innerText = `Secret: ${secret}`;
    QRCode.toCanvas(qrCanvas, uri, err => {
        if (err) console.error(err);
        qrCanvas.style.display = 'block'; // Показываем QR
    });
}

// Проверка / генерация TOTP
async function ensureTotp(user) {
    const path = `/home/${user}/.google_authenticator`;

    try {
        await cockpit.spawn(["test", "-f", path], { superuser: "require" });
    } catch {
        await cockpit.spawn([
            "sudo", "-u", user,
            "google-authenticator",
            "-t", "-d", "-f", "-r", "3", "-R", "30", "-W"
        ], { superuser: "require" });
    }
}

// Получение секрета из .google_authenticator
async function getSecret(user) {
    const path = `/home/${user}/.google_authenticator`;

    const data = await cockpit.spawn(
        ["head", "-n", "1", path],
        { superuser: "require" }
    );

    return data.trim();
}

// Генерация URI для TOTP
function buildUri(user, secret) {
    const issuer = "MyServer";
    return `otpauth://totp/${user}@${issuer}?secret=${secret}&issuer=${issuer}`;
}

loadUserData();  // Загружаем данные пользователя при старте