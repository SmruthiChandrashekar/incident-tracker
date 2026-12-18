import { createContext } from 'react';

// Holds who is logged in. Filled by AuthProvider, read with useAuth().
export const AuthContext = createContext(null);
