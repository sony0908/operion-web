/**
 * OPERION External Integrations Manager
 * Gestiona conexiones a Supabase (Postgres & Auth) y GitHub (Solo Lectura).
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { GitHubRepoSummary } from '../types.js';

export interface IntegrationHealth {
  service: string;
  connected: boolean;
  details: Record<string, any>;
  message: string;
}

export interface RepoSnapshot {
  repoRef: string;
  branch: string;
  totalFilesInTree: number;
  treePaths: string[];
  filesContent: Array<{ path: string; content: string }>;
}

let supabaseAdminClient: SupabaseClient | null = null;

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'OPERION-App-v2',
    Accept: 'application/vnd.github+json',
  };
  const token = process.env.GITHUB_TOKEN;
  if (token && !token.includes('tu_token')) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!url || !key || url.includes('tu-proyecto')) {
    return null;
  }

  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return supabaseAdminClient;
}

export async function testSupabaseConnection(): Promise<IntegrationHealth> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!url || !key || url.includes('tu-proyecto')) {
    return {
      service: 'supabase',
      connected: false,
      details: { urlConfigured: Boolean(url && !url.includes('tu-proyecto')) },
      message: 'Faltan credenciales de Supabase en las variables de entorno.',
    };
  }

  try {
    const client = getSupabaseAdmin();
    if (!client) {
      throw new Error('No se pudo inicializar el cliente de Supabase');
    }

    const { data, error } = await client.from('projects').select('count', { count: 'exact', head: true });

    if (error) {
      if (error.code === '42P01' || error.message.includes('does not exist') || error.code === 'PGRST204') {
        return {
          service: 'supabase',
          connected: true,
          details: { url, tablesReady: false, errorCode: error.code },
          message: 'Conectado a Supabase. Tablas pendientes de migración inicial.',
        };
      }
      return {
        service: 'supabase',
        connected: true,
        details: { url, error: error.message, code: error.code },
        message: `Conectado a Supabase API: ${error.message}`,
      };
    }

    return {
      service: 'supabase',
      connected: true,
      details: { url, tablesReady: true, count: data },
      message: 'Conexión exitosa a Supabase PostgreSQL.',
    };
  } catch (err: any) {
    return {
      service: 'supabase',
      connected: false,
      details: { error: err.message },
      message: `Fallo al conectar con Supabase: ${err.message}`,
    };
  }
}

export async function testGitHubConnection(): Promise<IntegrationHealth> {
  const token = process.env.GITHUB_TOKEN;
  const username = process.env.GITHUB_USERNAME || 'sony0908';

  try {
    if (token && !token.includes('tu_token')) {
      const res = await fetch('https://api.github.com/user', {
        signal: AbortSignal.timeout(6000),
        headers: githubHeaders(),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        return {
          service: 'github',
          connected: false,
          details: { status: res.status, error: errJson.message },
          message: `GitHub rechazó el token (${res.status}): ${errJson.message || 'Error de autenticación'}`,
        };
      }
      const userData = await res.json();
      return {
        service: 'github',
        connected: true,
        details: { login: userData.login, public_repos: userData.public_repos, mode: 'AUTHENTICATED_READ_ONLY' },
        message: `Autenticado con GitHub como @${userData.login} (solo lectura).`,
      };
    }

    const res = await fetch(`https://api.github.com/users/${username}`, {
      signal: AbortSignal.timeout(6000),
      headers: githubHeaders(),
    });
    if (!res.ok) {
      return {
        service: 'github',
        connected: false,
        details: { username, status: res.status },
        message: `No se pudo consultar el usuario público @${username}.`,
      };
    }
    const userData = await res.json();
    return {
      service: 'github',
      connected: true,
      details: { login: userData.login, public_repos: userData.public_repos, mode: 'PUBLIC_READ_ONLY' },
      message: `Conectado en modo repositorios públicos para @${userData.login}.`,
    };
  } catch (err: any) {
    return {
      service: 'github',
      connected: false,
      details: { error: err.message },
      message: `Error de red al consultar GitHub: ${err.message}`,
    };
  }
}

export async function fetchUserRepositories(): Promise<GitHubRepoSummary[]> {
  const token = process.env.GITHUB_TOKEN;
  const username = process.env.GITHUB_USERNAME || 'sony0908';
  const endpoint =
    token && !token.includes('tu_token')
      ? 'https://api.github.com/user/repos?sort=updated&per_page=40'
      : `https://api.github.com/users/${username}/repos?sort=updated&per_page=40`;

  try {
    const res = await fetch(endpoint, {
      signal: AbortSignal.timeout(8000),
      headers: githubHeaders(),
    });
    if (!res.ok) return [];
    const repos = await res.json();
    if (!Array.isArray(repos)) return [];
    return repos.map((r: any) => ({
      name: r.name,
      full_name: r.full_name,
      description: r.description || '',
      language: r.language || null,
      default_branch: r.default_branch || 'main',
      private: Boolean(r.private),
      updated_at: r.updated_at,
    }));
  } catch {
    return [];
  }
}

export async function fetchGitHubRepoSnapshot(repoRef: string): Promise<RepoSnapshot | null> {
  if (!repoRef || !repoRef.includes('/')) return null;

  try {
    const repoRes = await fetch(`https://api.github.com/repos/${repoRef}`, {
      signal: AbortSignal.timeout(6000),
      headers: githubHeaders(),
    });
    const repoMeta = repoRes.ok ? await repoRes.json() : null;
    const branch = repoMeta?.default_branch || 'main';

    const treeRes = await fetch(
      `https://api.github.com/repos/${repoRef}/git/trees/${branch}?recursive=1`,
      {
        signal: AbortSignal.timeout(7000),
        headers: githubHeaders(),
      }
    );

    if (!treeRes.ok) return null;
    const treeData = await treeRes.json();
    const allBlobs: string[] = (treeData.tree || [])
      .filter(
        (f: any) =>
          f.type === 'blob' &&
          !f.path.includes('node_modules/') &&
          !f.path.includes('.git/') &&
          !f.path.includes('dist/') &&
          !f.path.endsWith('.lock') &&
          !f.path.endsWith('package-lock.json')
      )
      .map((f: any) => f.path);

    const priorityPattern = /^(package\.json|README\.md|index\.html|vite\.config\.\w+|server\.\w+|src\/App\.\w+|src\/main\.\w+|src\/server\/routes\.\w+|supabase\/config\.toml|pyproject\.toml|requirements\.txt|Cargo\.toml)$/i;
    const prioritized = [
      ...allBlobs.filter((p) => priorityPattern.test(p)),
      ...allBlobs.filter((p) => !priorityPattern.test(p) && /\.(ts|tsx|js|jsx|py|sql|json|html)$/i.test(p)),
    ];

    const filesToRead = Array.from(new Set(prioritized)).slice(0, 6);
    const filesContent: Array<{ path: string; content: string }> = [];

    for (const filePath of filesToRead) {
      try {
        const rawRes = await fetch(
          `https://api.github.com/repos/${repoRef}/contents/${encodeURIComponent(filePath).replace(/%2F/g, '/')}`,
          {
            signal: AbortSignal.timeout(5000),
            headers: {
              ...githubHeaders(),
              Accept: 'application/vnd.github.raw+json',
            },
          }
        );
        if (rawRes.ok) {
          const text = await rawRes.text();
          filesContent.push({ path: filePath, content: text.slice(0, 2600) });
        }
      } catch {
        // continuar con el resto
      }
    }

    return {
      repoRef,
      branch,
      totalFilesInTree: allBlobs.length,
      treePaths: allBlobs.slice(0, 60),
      filesContent,
    };
  } catch {
    return null;
  }
}
