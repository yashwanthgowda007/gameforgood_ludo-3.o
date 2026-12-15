import './entrance.css'
import { authService } from './auth-service.js'
import { createHomeLobby } from './home-lobby.js'
import { createLoginScreen } from './login-screen.js'
import { table } from './main.js'

const root = document.querySelector('#entrance')
const login = createLoginScreen({
  root,
  authService,
  onAuthenticated(profile) {
    table.restoreProfileLook(profile)
    lobby.show(profile)
  },
})
const lobby = createHomeLobby({
  root,
  table,
  authService,
  onUpgrade: (profile) => login.show({ profile }),
  onSignOut: () => login.show(),
})

table.home(() => lobby.show())
login.show({ focus: false })
login.restore().catch(() => {})
