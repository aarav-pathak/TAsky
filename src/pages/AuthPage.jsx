import React from 'react';
import { SignInPage } from '../components/ui/sign-in-flow-1';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

export default function AuthPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  React.useEffect(() => {
    if (!loading && user) {
      // Small timeout to allow success animations to finish if they logged in
      setTimeout(() => navigate('/dashboard', { replace: true }), 1500)
    }
  }, [user, loading, navigate]);

  return <SignInPage />;
}
