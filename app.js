const secretBlock = document.getElementById("secret");
const qrCanvas = document.getElementById("qrcode");
const generateTotpBtn = document.getElementById("generate-totp-btn");
const userDisplay = document.getElementById("user-display");

let currentUser = "";

// Получение текущего пользователя из Cockpit
async function init() {
    try {
        // Слушаем изменения URL, так как Cockpit использует хеш для навигации между пользователями
        const updateFromLocation = async () => {
            const hash = window.location.hash.substring(1);
            if (hash && hash !== "users") { // "users" это путь списка, а не конкретного юзера
                currentUser = hash;
                userDisplay.innerText = `TOTP Setup for user: ${currentUser}`;
            } else {
                const data = await cockpit.spawn(["whoami"]);
                currentUser = data.trim();
                userDisplay.innerText = `TOTP Setup for: ${currentUser}`;
            }
        };

        window.addEventListener('hashchange', updateFromLocation);
        await updateFromLocation();
    } catch (err) {
        console.error("Failed to identify user", err);
        userDisplay.innerText = "Error identifying user";
    }
}

init();
async function generateTotp() {
    await ensureTotp(currentUser);
    const secret = await getSecret(currentUser);
    const uri = buildUri(currentUser, secret);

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
        // Запускаем без sudo внутри, так как cockpit.spawn(..., { superuser: "require" }) 
        // и так выполняет команду от root или через sudo/polkit, 
        // но google-authenticator лучше запускать от имени пользователя.
        await cockpit.spawn([
            "google-authenticator",
            "-t", "-d", "-f", "-r", "3", "-R", "30", "-W"
        ], { 
            superuser: "require",
            user: user
        });
    }
}

// Получение секрета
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

// Слушатель событий для кнопки генерации
generateTotpBtn.addEventListener("click", generateTotp);