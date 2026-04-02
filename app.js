let generateTotpBtn;
let userSelect;
let qrCanvas;
let secretBlock;
let statusBlock;

let users = [];

function bindDom() {
    generateTotpBtn = document.getElementById("generate-totp-btn");
    userSelect = document.getElementById("user-select");
    qrCanvas = document.getElementById("qrcode");
    secretBlock = document.getElementById("secret");
    statusBlock = document.getElementById("status");

    if (!generateTotpBtn || !userSelect || !qrCanvas || !secretBlock || !statusBlock) {
        console.error("TOTP UI elements were not found in DOM");
        return false;
    }

    generateTotpBtn.addEventListener("click", generateTotp);
    return true;
}

function setStatus(text) {
    statusBlock.innerText = text;
}

async function loadUsers() {
    const cmd = "getent passwd | awk -F: '($3 >= 1000 && $7 !~ /(nologin|false)$/) {print $1}'";
    const data = await cockpit.spawn(["sh", "-ec", cmd], { superuser: "require" });
    users = data
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));

    userSelect.innerHTML = "";
    users.forEach((user) => {
        const option = document.createElement("option");
        option.value = user;
        option.textContent = user;
        userSelect.appendChild(option);
    });
}

async function init() {
    if (!bindDom()) {
        return;
    }

    try {
        await loadUsers();
        if (users.length === 0) {
            setStatus("Не найдено пользователей для настройки TOTP.");
            generateTotpBtn.disabled = true;
            return;
        }

        setStatus(`Найдено пользователей: ${users.length}`);
        generateTotpBtn.disabled = false;
    } catch (error) {
        console.error(error);
        setStatus("Ошибка загрузки списка пользователей. Проверьте права администратора.");
        generateTotpBtn.disabled = true;
    }
}

async function generateTotp() {
    const selectedUser = userSelect.value;
    if (!selectedUser) {
        setStatus("Выберите пользователя.");
        return;
    }

    setStatus(`Генерация TOTP для ${selectedUser}...`);
    generateTotpBtn.disabled = true;

    try {
        const secret = await ensureTotp(selectedUser);
        const uri = buildUri(selectedUser, secret);

        secretBlock.innerText = `Пользователь: ${selectedUser}\nСекрет: ${secret}`;
        QRCode.toCanvas(qrCanvas, uri, (err) => {
            if (err) {
                console.error(err);
                setStatus(`Ошибка построения QR для ${selectedUser}.`);
                return;
            }

            qrCanvas.style.display = "block";
            setStatus(`TOTP готов для ${selectedUser}.`);
        });
    } catch (error) {
        console.error(error);
        setStatus(`Не удалось создать TOTP для ${selectedUser}.`);
    } finally {
        generateTotpBtn.disabled = false;
    }
}

async function getUserHome(user) {
    const data = await cockpit.spawn(["sh", "-ec", `getent passwd ${user} | cut -d: -f6`], {
        superuser: "require"
    });

    return data.trim();
}

function escapeShellArg(value) {
    return `'${value.replace(/'/g, `'\\''`)}'`;
}

function generateBase32Secret(length = 32) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const random = new Uint8Array(length);
    crypto.getRandomValues(random);

    return Array.from(random, (value) => alphabet[value % alphabet.length]).join("");
}

function generateScratchCode() {
    const random = new Uint32Array(1);
    crypto.getRandomValues(random);

    return String(10000000 + (random[0] % 90000000));
}

function buildGoogleAuthenticatorFile(secret) {
    const scratchCodes = Array.from({ length: 5 }, () => generateScratchCode());

    return [
        secret,
        '" RATE_LIMIT 3 30',
        '" WINDOW_SIZE 17',
        '" DISALLOW_REUSE',
        '" TOTP_AUTH',
        ...scratchCodes
    ].join("\n");
}

async function ensureTotp(user) {
    const homePath = await getUserHome(user);
    const path = `${homePath}/.google_authenticator`;

    const escapedUser = escapeShellArg(user);
    const escapedPath = escapeShellArg(path);
    const secret = generateBase32Secret();
    const fileContent = buildGoogleAuthenticatorFile(secret);
    const escapedContent = escapeShellArg(fileContent);
    const command = `umask 077; printf '%s\n' ${escapedContent} > ${escapedPath}; chown ${escapedUser} ${escapedPath}`;
    await cockpit.spawn(["sh", "-ec", command], { superuser: "require" });

    return secret;
}

async function getSecret(user) {
    const homePath = await getUserHome(user);
    const path = `${homePath}/.google_authenticator`;

    const data = await cockpit.spawn(["head", "-n", "1", path], {
        superuser: "require"
    });

    return data.trim();
}

function buildUri(user, secret) {
    const issuer = "Cockpit";
    return `otpauth://totp/${encodeURIComponent(user)}@${encodeURIComponent(issuer)}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}`;
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
} else {
    init();
}