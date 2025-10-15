const socket = io();

// --- Elementos de la pantalla de inicio ---
const loginScreen = document.getElementById('login-screen');
const nameInput = document.getElementById('name-input');
const joinButton = document.getElementById('join-button');
const gameContainer = document.getElementById('game-container');

// --- Elementos de la sala de espera ---
const lobbyDiv = document.getElementById('lobby');
const playerList = document.getElementById('player-list');
const startGameButton = document.getElementById('start-game-button');

// --- Elementos del juego ---
const mainTitle = document.getElementById('main-title');
const gameBoard = document.getElementById('game-board');
const playerNameSpan = document.getElementById('player-name');
const turnInfoSpan = document.getElementById('turn-info');
const playerHandDiv = document.getElementById('player-hand');
const discardPileDiv = document.getElementById('discard-pile');
const drawPileDiv = document.getElementById('draw-pile');
const unoButton = document.getElementById('uno-button');
const unoStatus = document.getElementById('uno-status');
const activeColorDisplay = document.getElementById('active-color-display');

// --- Lógica de Inicio ---
joinButton.addEventListener('click', () => {
    const name = nameInput.value.trim();
    if (name) {
        socket.emit('joinGame', name);
        loginScreen.classList.add('hidden');
        gameContainer.classList.remove('hidden');
        playerNameSpan.textContent = name;
    } else {
        alert('Please enter a name to play.');
    }
});

// --- NUEVO: Lógica de la Sala de Espera ---
socket.on('lobbyUpdate', (data) => {
    playerList.innerHTML = ''; // Limpiar la lista
    data.players.forEach((player, index) => {
        const playerItem = document.createElement('li');
        playerItem.textContent = player.name;
        if (index === 0) { // El primer jugador es el host
            const hostTag = document.createElement('span');
            hostTag.className = 'host-tag';
            hostTag.textContent = 'Host';
            playerItem.appendChild(hostTag);
        }
        playerList.appendChild(playerItem);
    });

    // Mostrar el botón de inicio solo al host si hay suficientes jugadores
    const amIHost = socket.id === data.hostId;
    if (amIHost && data.players.length >= 2) {
        startGameButton.classList.remove('hidden');
    } else {
        startGameButton.classList.add('hidden');
    }
});

// --- Lógica del Juego ---
socket.on('gameStarted', () => {
    // Cuando el juego empieza, ocultamos la sala de espera y mostramos el tablero
    lobbyDiv.classList.add('hidden');
    mainTitle.classList.remove('hidden');
    gameBoard.classList.remove('hidden');
});

socket.on('gameState', (state) => {
    // ... (el resto de esta función no cambia)
    const topCard = state.discardPile[state.discardPile.length - 1];
    updateCardDiv(discardPileDiv, topCard);
    turnInfoSpan.textContent = state.currentPlayerName;
    if (state.currentPlayerId === socket.id) {
        document.body.style.backgroundColor = '#2a472a';
    } else {
        document.body.style.backgroundColor = '';
    }
    if (state.activeColor) {
        activeColorDisplay.textContent = state.activeColor.toUpperCase();
        activeColorDisplay.style.color = state.activeColor === 'yellow' ? 'gold' : state.activeColor;
    }
    if (state.unoCalledPlayer) {
        unoStatus.textContent = `${state.unoCalledPlayer} has called UNO!`;
        unoStatus.classList.add('visible');
    } else {
        unoStatus.classList.remove('visible');
    }
});

// Cuando recibimos las cartas, significa que el juego empezó
socket.on('hand', (hand) => {
    lobbyDiv.classList.add('hidden'); // Ocultar la sala de espera por si acaso
    mainTitle.classList.remove('hidden');
    gameBoard.classList.remove('hidden');

    playerHandDiv.innerHTML = '';
    hand.forEach(card => {
        const cardDiv = document.createElement('div');
        updateCardDiv(cardDiv, card);
        cardDiv.classList.add('player-card');
        cardDiv.addEventListener('click', () => {
            if (card.color === 'wild') {
                let chosenColor = '';
                while (!['red', 'blue', 'green', 'yellow'].includes(chosenColor)) {
                    chosenColor = prompt("Choose a color: red, blue, green, o yellow").toLowerCase();
                }
                socket.emit('playCard', { card: card, chosenColor: chosenColor });
            } else {
                socket.emit('playCard', { card: card });
            }
        });
        playerHandDiv.appendChild(cardDiv);
    });
});

// Evento para el botón de iniciar partida
startGameButton.addEventListener('click', () => {
    socket.emit('startGameManually');
});

// ... (El resto de los eventos y la función updateCardDiv no cambian)
drawPileDiv.addEventListener('click', () => socket.emit('drawCard'));
unoButton.addEventListener('click', () => socket.emit('callUno'));
socket.on('message', (message) => alert(message));
function updateCardDiv(div, card) { if (card) { div.className = `card ${card.color}`; div.innerHTML = ''; if (card.color === 'wild') { div.innerHTML = `<div>WILD</div><div style="font-size:10px;">Color Change</div>`; } else { const typeLabel = document.createElement('div'); typeLabel.className = 'verb-type'; typeLabel.textContent = card.type.toUpperCase(); div.appendChild(typeLabel); const verbWord = document.createElement('p'); verbWord.className = 'verb-word'; verbWord.textContent = card.verb; div.appendChild(verbWord); const otherForms = document.createElement('div'); otherForms.style.fontSize = '8px'; otherForms.textContent = `(${card.fullVerb.base}, ${card.fullVerb.simple}, ${card.fullVerb.participle}, ${card.fullVerb.gerund})`; div.appendChild(otherForms); } } else { div.className = 'card'; div.textContent = ''; } }