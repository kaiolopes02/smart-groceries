package br.com.smartgroceries.security;

/** Usuário autenticado pelo token do Firebase. */
public record AppUser(String uid, String email, boolean emailVerified, boolean anonymous) {}
