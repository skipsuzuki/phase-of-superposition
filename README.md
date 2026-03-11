# Phase of Superposition 🌌

A quantum physics-themed puzzle game where you navigate between two phases of reality to solve mysterious chambers and unlock ancient secrets.

## Overview

**Phase of Superposition** (重ね合わせの位相) is a web-based puzzle adventure game inspired by quantum mechanics. Players control a character who can switch between two quantum phases to manipulate the environment, activate ancient altars, and progress through interconnected levels.

## Game Features

🎮 **Gameplay Mechanics:**
- **Phase Switching**: Toggle between Phase A (cyan) and Phase B (magenta) to interact with different world elements
- **Quantum Bridges**: Cross barriers that only appear in specific phases
- **Ancient Altars**: Activate all altars in each chamber to unlock the exit gate
- **Smooth Movement**: Responsive player controls with trail effects
- **Atmospheric Audio**: Original synthesized sound effects for actions

📱 **Mobile Optimized:**
- Touch-friendly joystick controls
- Adaptive button layout for all screen sizes
- Optimized HUD for mobile devices
- Responsive viewport configuration

🎨 **Visual Design:**
- Stylized dark sci-fi aesthetic
- Phase-specific color themes
- Particle effects for interactions
- Parallax background with twinkling stars
- Smooth animations and transitions

## How to Play

### Desktop Controls
- **Movement**: `WASD` or Arrow Keys
- **Phase Switch**: `SPACE`
- **Restart Level**: `R`
- **Back to Menu**: `ESC`

### Mobile Controls
- **Movement**: On-screen joystick (bottom-left)
- **Phase Switch**: Large circular button (bottom-right)
- **Restart**: Small button (bottom-left corner)
- **Menu**: Small button (near phase button)

### Objective
1. Navigate through each chamber
2. Locate all sacred altars (祭壇)
3. Switch phases strategically to reach each altar
4. Once all altars are activated, the exit gate opens
5. Reach the next chamber
6. Complete all 6 stages to achieve enlightenment

## Game Structure

### Stages
1. **覚醒** (Awakening) - Learn the basics
2. **試練** (Trial) - First real challenge
3. **深化** (Deepening) - Phase mechanics complexity
4. **融合** (Fusion) - Dual-phase puzzles
5. **超越** (Transcendence) - Advanced challenges
6. **悟り** (Enlightenment) - Final revelation

Each stage contains multiple chambers with increasing difficulty.

## Technical Details

### Technology Stack
- **HTML5 Canvas**: Core rendering engine
- **JavaScript (ES6+)**: Game logic and interactions
- **Web Audio API**: Procedural sound generation
- **Responsive Design**: Mobile-first approach

### Project Structure
```
q-puzzle/
├── index.html          # Main HTML file
├── script.js           # Complete game implementation
├── style.css           # Styling and responsive layout
├── README.md           # This file
└── .gitignore          # Git configuration
```

### Key Classes
- `Game`: Main game controller and state manager
- `InputManager`: Keyboard and touch input handling
- `Camera`: Viewport management and follow behavior
- `ParticleSystem`: Visual effects engine
- `SoundManager`: Web Audio API synthesizer

## Setup and Installation

### Quick Start
1. Clone the repository
2. Open `index.html` in a modern web browser
3. Click or press Space to start

### Requirements
- Modern browser (Chrome, Firefox, Safari, Edge)
- HTML5 Canvas support
- ES6 JavaScript support
- Touch support (optional, for mobile)

### No Build Required
This is a standalone HTML/CSS/JS project with no dependencies. Simply open in your browser and play!

## Mobile Testing

### Test on Different Devices
```bash
# Using Chrome DevTools
1. Open DevTools (F12)
2. Click the device toggle (mobile icon)
3. Select device type (iPhone, iPad, Android, etc.)
4. Refresh the page

# Or test directly on mobile
1. Find your computer's IP address
2. Navigate to http://[YOUR_IP]:8080 on your phone
3. Game is fully playable on touch devices
```

### Responsive Breakpoints
- **Mobile**: < 600px (touch-optimized)
- **Tablet**: 600px - 1024px (hybrid controls)
- **Desktop**: > 1024px (keyboard-optimized)

## Game Design

### Phase Mechanics
- **Phase A (Cyan)**: Primary reality with cyan structures
- **Phase B (Magenta)**: Alternate reality with magenta structures
- **Bridges**: Only traversable in specific phases
- **Barriers**: Block movement based on phase matching

### Audio Design
Each action has its own synthesized tone:
- Phase switch: Distinctive pitch sweep
- Altar activation: Harmonic chord sequence
- Gate opening: Ascending frequency sweep
- Stage clear: Celebratory note progression

## Development

### Built with Claude AI
This game was developed using Claude (Anthropic's AI assistant) with iterative refinement of:
- Game mechanics and physics
- Visual design and effects
- Mobile responsiveness
- UI/UX optimization

### Version History
- **v1.0** (2026-03-11): Initial release with 6 complete stages
- Full mobile touch support
- Complete audio system
- Responsive design

## Future Enhancements

Possible additions for future versions:
- Local high scores leaderboard
- Level editor for custom stages
- Multiplayer cooperative mode
- Additional visual themes
- Extended stage collection
- Difficulty modes
- Achievement system

## Performance

### Optimization Features
- Efficient canvas rendering
- Particle system cap (600 max particles)
- Camera culling for off-screen objects
- Optimized touch event handling
- Touch deadzone for joystick stability

### Browser Support
- ✅ Chrome/Chromium (recommended)
- ✅ Firefox
- ✅ Safari (desktop and iOS)
- ✅ Edge
- ✅ Mobile Safari
- ✅ Chrome Mobile
- ✅ Android Firefox

## License

This project is open source and available for educational and personal use.

## Credits

**Game Design & Development**: Claude AI (Anthropic)
**Concept**: Quantum physics-inspired puzzle mechanics
**Audio**: Procedural synthesis via Web Audio API
**Inspiration**: Portal, Braid, and other puzzle games

---

## Troubleshooting

### Touch controls not working?
- Ensure you're on a touch device or using mobile emulation
- Try refreshing the page
- Check browser console for errors

### Sound not playing?
- Unmute your device
- Some browsers require user interaction to play audio
- Try pressing a key or clicking to enable audio context

### Performance issues?
- Close other browser tabs
- Reduce graphics quality in browser settings
- Try a different browser
- Clear browser cache

---

**Enjoy the game and explore the mysteries of quantum superposition!** 🌌

For updates and more games, visit: [Project Repository](https://github.com)
