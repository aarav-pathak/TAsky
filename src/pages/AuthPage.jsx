import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { signInWithEmail, signUpWithEmail, signInWithGoogle, handleGoogleRedirectResult } from '../lib/auth'
import { ArrowRight, CheckCircle2 } from 'lucide-react'

// Enhanced Auth Page using Framer Motion
export default function AuthPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [step, setStep] = useState('email') // 'email' | 'password' | 'success'
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()

  // Handle Google redirect result (fallback for mobile/legacy)
  useEffect(() => {
    const checkRedirect = async () => {
      try {
        const result = await handleGoogleRedirectResult()
        if (result?.user) {
          navigate('/dashboard', { replace: true })
        }
      } catch (err) {
        if (err?.code !== 'auth/no-auth-event') {
          console.error("Redirect error:", err)
        }
      }
    }
    checkRedirect()
  }, [navigate])

  // Redirect if already logged in
  useEffect(() => {
    if (!authLoading && user && step !== 'success') {
      navigate('/dashboard', { replace: true })
    }
  }, [user, authLoading, navigate, step])

  const handleNextStep = (e) => {
    e.preventDefault()
    if (step === 'email' && email) {
      setError('')
      setStep('password')
    }
  }

  const handleFinalAuth = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await signInWithEmail(email, password)
      setStep('success')
      setTimeout(() => navigate('/dashboard', { replace: true }), 1500)
    } catch (err) {
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        try {
          await signUpWithEmail(email, password)
          setStep('success')
          setTimeout(() => navigate('/dashboard', { replace: true }), 1500)
        } catch (signUpErr) {
          setError(signUpErr.message || 'Authentication failed')
        }
      } else {
        setError(err.message || 'Authentication failed')
      }
    } finally {
      setLoading(false)
    }
  }
  
  const handleGoogleSubmit = async () => {
    setLoading(true)
    setError('')
    try {
      const result = await signInWithGoogle()
      if (result?.user) {
        setStep('success')
        setTimeout(() => navigate('/dashboard', { replace: true }), 1000)
      }
    } catch (err) {
      setError(err.message || 'Google Auth failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex w-full flex-col min-h-screen bg-black relative overflow-hidden">
      {/* Background Subtle Gradient Layer instead of heavy WebGL */}
      <div className="absolute inset-0 z-0 bg-[#050505]">
         <div className="absolute top-0 inset-x-0 h-1/2 bg-gradient-to-b from-steel-900/40 to-transparent" />
         <div className="absolute bottom-0 inset-x-0 h-1/3 bg-gradient-to-t from-black to-transparent" />
         <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(40,45,50,0.6)_0%,_transparent_100%)] opacity-70" />
      </div>

      <div className="relative z-10 flex flex-col items-center justify-center flex-1 px-4">
        <div className="w-full max-w-sm">
          <AnimatePresence mode="wait">
            {step === "email" ? (
              <motion.div 
                key="email"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-8 text-center"
              >
                <div className="space-y-2">
                  <h1 className="text-4xl font-bold text-white flex items-center justify-center gap-3">
                     <div className="w-10 h-10 bg-white text-black rounded-lg flex items-center justify-center font-bold text-2xl">T</div>
                     TaskFlow
                  </h1>
                  <p className="text-steel-400 text-lg font-light pt-2">Architect your workflow.</p>
                </div>
                
                {error && (
                   <div className="text-red-400 text-sm bg-red-500/10 py-2 rounded-full border border-red-500/20 backdrop-blur-sm">
                     {error}
                   </div>
                )}

                <form onSubmit={handleNextStep} className="space-y-4">
                  <div className="relative group">
                    <input 
                      type="email" 
                      placeholder="Enter your email"
                      className="w-full bg-white/5 border border-white/10 rounded-full py-4 px-6 text-white outline-none focus:border-white/30 transition-all text-center placeholder:text-steel-500"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                    <button type="submit" className="absolute right-2 top-2 bg-white text-black p-2 rounded-full hover:scale-105 transition-transform h-10 w-10 flex items-center justify-center">
                        <ArrowRight size={20} />
                    </button>
                  </div>
                  
                  <div className="flex items-center gap-4 py-2">
                    <div className="h-px bg-white/10 flex-1" />
                    <span className="text-white/40 text-sm">or</span>
                    <div className="h-px bg-white/10 flex-1" />
                  </div>
                  
                  <button 
                    type="button" 
                    onClick={handleGoogleSubmit}
                    disabled={loading}
                    className="w-full py-4 px-6 rounded-full border border-white/10 text-white/70 flex items-center justify-center gap-3 hover:bg-white/10 transition-colors bg-white/5 disabled:opacity-50"
                  >
                    <svg width="20" height="20" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                        <path fill="#EA4335" d="M24 9.5c3.14 0 5.95 1.08 8.17 2.85l6.1-6.1C34.46 3.1 29.55 1 24 1 14.82 1 7.07 6.48 3.69 14.17l7.09 5.51C12.5 13.36 17.76 9.5 24 9.5z"/>
                        <path fill="#4285F4" d="M46.1 24.55c0-1.64-.15-3.22-.42-4.73H24v9.17h12.42c-.54 2.9-2.17 5.36-4.63 7.01l7.18 5.58C43.19 37.17 46.1 31.3 46.1 24.55z"/>
                        <path fill="#FBBC05" d="M10.78 28.32A14.5 14.5 0 0 1 9.5 24c0-1.5.26-2.95.72-4.32l-7.09-5.51A23.02 23.02 0 0 0 1 24c0 3.7.88 7.2 2.44 10.28l7.34-5.96z"/>
                        <path fill="#34A853" d="M24 47c5.55 0 10.2-1.84 13.6-4.99l-7.18-5.58c-1.88 1.27-4.3 2.02-6.42 2.02-6.24 0-11.5-3.86-13.22-9.13l-7.34 5.96C7.07 41.52 14.82 47 24 47z"/>
                    </svg>
                    Continue with Google
                  </button>
                </form>
              </motion.div>
            ) : step === "password" ? (
                <motion.div 
                key="password"
                initial={{ opacity: 0, x: 50 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -50 }}
                className="space-y-6 text-center"
              >
                <div className="space-y-2">
                   <h2 className="text-3xl font-bold text-white tracking-tight">Security</h2>
                   <p className="text-steel-400 font-light">{email}</p>
                </div>
                
                {error && (
                   <div className="text-red-400 text-sm bg-red-500/10 py-2 rounded-full border border-red-500/20 backdrop-blur-sm mx-auto text-center">
                     {error}
                   </div>
                )}
                
                <form onSubmit={handleFinalAuth} className="space-y-4">
                    <input 
                      type="password" 
                      placeholder="Enter password"
                      className="w-full bg-white/5 border border-white/10 rounded-full py-4 px-6 text-white outline-none focus:border-white/30 text-center placeholder:text-steel-500"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoFocus
                    />
                    <div className="flex gap-3 pt-2">
                        <button type="button" disabled={loading} onClick={() => {setStep("email"); setError('')}} className="flex-1 py-3.5 rounded-full border border-white/10 text-white/50 hover:bg-white/5 hover:text-white transition-colors">Back</button>
                        <button type="submit" disabled={loading} className="flex-[2] py-3.5 rounded-full bg-white text-black font-semibold hover:bg-white/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50">
                           {loading && <span className="animate-spin w-4 h-4 border-2 border-black/40 border-t-black rounded-full"></span>}
                           Sign In
                        </button>
                    </div>
                </form>
              </motion.div>
            ) : (
              <motion.div 
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex flex-col items-center gap-6 text-center"
              >
                <div className="w-24 h-24 bg-gradient-to-br from-white to-steel-300 rounded-full flex items-center justify-center shadow-[0_0_60px_rgba(255,255,255,0.2)]">
                    <CheckCircle2 size={48} className="text-black" />
                </div>
                <h1 className="text-3xl font-bold text-white tracking-tight">Identity Verified</h1>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
