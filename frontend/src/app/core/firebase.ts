import { initializeApp } from 'firebase/app';
import { environment } from '../../environments/environment';

/** Uma única instância do app Firebase para toda a aplicação. */
export const firebaseApp = initializeApp(environment.firebase);
