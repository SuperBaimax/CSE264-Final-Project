import { useState } from 'react'
import LoginPage from './LoginPage.jsx'
import Dashboard from './Dashboard.jsx'

//We need real login, dashboard and other stuff that need API
//Admin part is also needed rn

// We need to set the API in env
// use  in LoginPage.jsx when sending sign-in or register request
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

function App() {
  // temp so we can login
  const [signedIn, setSignedIn] = useState(false)

  //fetch
  const [data] = useState({})

  //When signed in its Dashboard and passes the account data as different props
  return signedIn
    ? <Dashboard {...data} onSignOut={() => setSignedIn(false)} />
    : <LoginPage onSignIn={() => setSignedIn(true)} />
}

export default App
