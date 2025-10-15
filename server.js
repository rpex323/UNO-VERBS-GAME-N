const express = require('express');
const http = require('http');
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

const COLORS = ['red', 'blue', 'green', 'yellow'];
const VERBS = [ { base: 'go', simple: 'went', participle: 'gone', gerund: 'going' }, { base: 'do', simple: 'did', participle: 'done', gerund: 'doing' }, { base: 'see', simple: 'saw', participle: 'seen', gerund: 'seeing' }, { base: 'make', simple: 'made', participle: 'made', gerund: 'making' }, { base: 'eat', simple: 'ate', participle: 'eaten', gerund: 'eating' }, { base: 'write', simple: 'wrote', participle: 'written', gerund: 'writing' }, { base: 'take', simple: 'took', participle: 'taken', gerund: 'taking' }, { base: 'run', simple: 'ran', participle: 'run', gerund: 'running' }, { base: 'swim', simple: 'swam', participle: 'swum', gerund: 'swimming' }, { base: 'speak', simple: 'spoke', participle: 'spoken', gerund: 'speaking' }];
const CARD_TYPES = ['base', 'simple', 'participle', 'gerund'];

let players = [];
let gameState = {
    deck: [],
    discardPile: [],
    currentPlayerIndex: 0,
    direction: 1,
    activeColor: null,
    unoCalledPlayer: null,
};

function resetGameState() {
    console.log("Reiniciando el estado del juego.");
    players = [];
    gameState = { deck: [], discardPile: [], currentPlayerIndex: 0, direction: 1, activeColor: null, unoCalledPlayer: null, };
    io.emit('lobbyUpdate', { players: [], hostId: null });
}

function updateLobby() {
    io.emit('lobbyUpdate', {
        players: players.map(p => ({ name: p.name })),
        hostId: players.length > 0 ? players[0].id : null,
    });
}

// --- CORRECCIÓN #2: Lógica para rellenar el mazo si se vacía ---
function refillDeck() {
    if (gameState.deck.length > 0) return; // Si no está vacío, no hacer nada

    console.log("El mazo está vacío. Rellenando desde la pila de descarte...");
    const topCard = gameState.discardPile.pop(); // Guardar la carta superior
    gameState.deck = gameState.discardPile; // El resto de la pila se convierte en el nuevo mazo
    gameState.discardPile = [topCard]; // La pila de descarte ahora solo tiene la carta superior
    shuffle(gameState.deck);
    io.emit('message', 'The discard pile was shuffled to create a new deck!');
}

function startGame() {
    if (players.length < 2) return;
    console.log(`¡Comenzando juego con ${players.length} jugadores!`);
    io.emit('gameStarted');
    gameState.deck = createDeck();
    shuffle(gameState.deck);
    gameState.discardPile = [];
    players.forEach(player => { player.hand = gameState.deck.splice(0, 7); });
    let firstCard = gameState.deck.pop();
    while(firstCard.color === 'wild') { gameState.deck.push(firstCard); shuffle(gameState.deck); firstCard = gameState.deck.pop(); }
    gameState.discardPile.push(firstCard);
    gameState.activeColor = firstCard.color;
    gameState.unoCalledPlayer = null;
    gameState.currentPlayerIndex = 0;
    broadcastState();
}

function broadcastState() {
    if (players.length === 0) return;
    const currentPlayer = players[gameState.currentPlayerIndex];
    if (!currentPlayer) { resetGameState(); return; }
    const stateForClients = {
        discardPile: gameState.discardPile,
        currentPlayerId: currentPlayer.id,
        currentPlayerName: currentPlayer.name,
        activeColor: gameState.activeColor,
        unoCalledPlayer: gameState.unoCalledPlayer,
    };
    io.emit('gameState', stateForClients);
    players.forEach(player => { io.to(player.id).emit('hand', player.hand); });
}

function isValidPlay(card, topCard, activeColor) {
    if (card.color === 'wild') return true;
    if (card.color === activeColor) return true;
    if (topCard.fullVerb && card.fullVerb && card.fullVerb.base === topCard.fullVerb.base) return true;
    return false;
}

function nextTurn() {
    gameState.currentPlayerIndex = (gameState.currentPlayerIndex + gameState.direction + players.length) % players.length;
    gameState.unoCalledPlayer = null;
}

function getRandomVerb() { const index = Math.floor(Math.random() * VERBS.length); return VERBS[index]; }
function createDeck() { const deck = []; for (let repetition = 0; repetition < 4; repetition++) { for (const color of COLORS) { const verbSet = getRandomVerb(); for (const type of CARD_TYPES) { deck.push({ color: color, type: type, verb: verbSet[type], fullVerb: verbSet, }); } } } for (let i = 0; i < 4; i++) { deck.push({ color: 'wild', type: 'WILD', verb: 'Color change', fullVerb: null }); } return deck; }
function shuffle(deck) { for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[deck[i], deck[j]] = [deck[j], deck[i]]; } }

io.on('connection', (socket) => {
    console.log(`Usuario conectado: ${socket.id}`);

    socket.on('joinGame', (name) => {
        // --- CORRECCIÓN #3: Validar nombres de usuario duplicados o vacíos ---
        if (name.trim() === '') {
            return socket.emit('message', 'Error: Name cannot be empty.');
        }
        if (players.some(p => p.name.toLowerCase() === name.toLowerCase())) {
            return socket.emit('message', `Error: The name "${name}" is already in use`);
        }

        if (gameState.discardPile.length > 0) {
            socket.emit('message', 'The game has already started. Please wait for the next round.');
            return;
        }
        players.push({ id: socket.id, name: name, hand: [], unoCalled: false });
        updateLobby();
    });

    socket.on('startGameManually', () => {
        if (players.length > 0 && socket.id === players[0].id) {
            if (players.length >= 2) {
                startGame();
            } else {
                socket.emit('message', 'You need at least 2 players to start.');
            }
        }
    });

    socket.on('disconnect', () => {
        const playerIndex = players.findIndex(p => p.id === socket.id);
        if (playerIndex !== -1) {
            const isGameInProgress = gameState.discardPile.length > 0;
            const wasHost = playerIndex === 0; // --- CORRECCIÓN #1: Saber si el que se va era el host ---
            const disconnectedPlayer = players[playerIndex];
            players.splice(playerIndex, 1);
            
            if (isGameInProgress) {
                io.emit('message', `${disconnectedPlayer.name} has quit. The game will restart.`);
                resetGameState();
            } else {
                // --- CORRECCIÓN #1: Si el host se va, se actualiza la sala para asignar un nuevo host ---
                io.emit('message', `${disconnectedPlayer.name} has left the room.`);
                if (wasHost && players.length > 0) {
                    io.emit('message', `${players[0].name} is the new host!`);
                }
                updateLobby();
            }
        }
    });

    socket.on('playCard', (data) => {
        const player = players.find(p => p.id === socket.id);
        const playerIndex = players.findIndex(p => p.id === socket.id);
        if (!player || playerIndex !== gameState.currentPlayerIndex) { return socket.emit('message', 'It is not your turn or you are not in the game.'); }
        const { card: cardToPlay, chosenColor } = data;
        const cardInHandIndex = player.hand.findIndex(c => c.color === cardToPlay.color && c.type === cardToPlay.type && c.verb === cardToPlay.verb);
        if (cardInHandIndex === -1) { return socket.emit('message', 'That card is not in your hand or is not valid.'); }
        const cardInHand = player.hand[cardInHandIndex];
        const topCard = gameState.discardPile[gameState.discardPile.length - 1];
        if (isValidPlay(cardInHand, topCard, gameState.activeColor)) {
            player.hand.splice(cardInHandIndex, 1);
            gameState.discardPile.push(cardInHand);
            gameState.activeColor = (cardInHand.color === 'wild') ? chosenColor : cardInHand.color;
            if (player.hand.length === 1 && !player.unoCalled) {
                socket.emit('message', 'You forgot to call UNO! You draw 5 cards.');
                for(let i=0; i<5; i++) {
                    refillDeck(); // --- CORRECCIÓN #2: Rellenar mazo si es necesario ---
                    if (gameState.deck.length > 0) player.hand.push(gameState.deck.pop());
                }
            }
            player.unoCalled = false;
            if (player.hand.length === 0) {
                io.emit('message', `¡${player.name} has won! The next game will start soon.`);
                resetGameState();
                return;
            }
            nextTurn();
            broadcastState();
        } else {
            const verbInfo = topCard.fullVerb ? `or some of the verbal forms of the verb '${topCard.fullVerb.base.toUpperCase()}'` : '';
            socket.emit('message', `Invalid play. You must play a card of the same color ${gameState.activeColor.toUpperCase()} ${verbInfo}.`);
        }
    });

    socket.on('drawCard', () => {
        const playerIndex = players.findIndex(p => p.id === socket.id);
        if (playerIndex !== gameState.currentPlayerIndex) { return socket.emit('message', 'It is not your turn.'); }
        const player = players[playerIndex];
        
        refillDeck(); // --- CORRECCIÓN #2: Rellenar mazo antes de robar ---
        if (gameState.deck.length > 0) {
            player.hand.push(gameState.deck.pop());
        } else {
            return socket.emit('message', 'There are no cards to draw.');
        }

        nextTurn();
        broadcastState();
    });
    
    socket.on('callUno', () => {
        const player = players.find(p => p.id === socket.id);
        if (player && player.hand.length === 2) {
            player.unoCalled = true;
            gameState.unoCalledPlayer = player.name;
            io.emit('message', `¡${player.name} has called UNO!`);
            broadcastState();
        } else {
            socket.emit('message', 'You can only call UNO when you have 2 cards left.');
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Servidor corriendo en el puerto ${PORT}`);
});