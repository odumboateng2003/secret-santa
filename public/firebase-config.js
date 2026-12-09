import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

const firebaseConfig = {
  apiKey: "AIzaSyCWjBKc_PfUyoRjD-UCK9zd9FJn_5Z4Y6w",
  authDomain: "secret-santa-ba4dd.firebaseapp.com",
  projectId: "secret-santa-ba4dd",
  storageBucket: "secret-santa-ba4dd.firebasestorage.app",
  messagingSenderId: "413463638794",
  appId: "1:413463638794:web:a6c278f2fd0c020dd100f3"
};

export const app = initializeApp(firebaseConfig);