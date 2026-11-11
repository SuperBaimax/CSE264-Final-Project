import {useState, useEffect} from 'react'

// Base URL for your Express API. Set VITE_API_URL in client/.env to change it.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'


function App() {
  const [apiStatus, setAPIStatus] = useState()

  useEffect(() => {
    fetch(`${API_URL}/up`)
    .then(res => res.json())
    .then(result => {
      console.log(result.status)
      setAPIStatus(result)
    })
    .catch(() => setAPIStatus({status: 'down'}))
  }, [])

  
  return (
    <div>
    <h1>To get started, begin editing src/App.jsx</h1>
    {apiStatus ? <h2>Testing app end point: <div style={{color: apiStatus.status === 'up' ? 'green':'red'}}>{apiStatus.status}</div></h2>:null }
    </div>
  )
   
}

export default App;
