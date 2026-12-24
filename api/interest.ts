import { timingSafeEqual } from 'node:crypto';
import { sql } from '@vercel/postgres';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Player interest form (Vercel serverless function).
 *
 *  POST /api/interest — public: records one submission (validated).
 *  GET  /api/interest — admin only: lists submissions, which contain personal
 *                       data (names, phone numbers). Requires the
 *                       INTEREST_ADMIN_TOKEN env variable and the header
 *                       "Authorization: Bearer <token>"; disabled when unset.
 *
 * INTEREST_ALLOWED_ORIGIN (optional) restricts which site may POST from a browser.
 */

const MAX_LENGTH = {
  first_name: 100,
  last_name: 100,
  phone: 20,
  sport: 20,
  city: 100,
  club: 200,
} as const;

const PHONE_RE = /^\+?[0-9][0-9 ().-]{5,19}$/;

interface Interest {
  first_name: string;
  last_name: string;
  phone: string;
  age: number;
  sport: string;
  city: string;
  club: string | null;
}

function tokenMatches(header: string | undefined, expected: string): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(header.slice(7));
  const wanted = Buffer.from(expected);
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted);
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

function parseInterest(body: unknown): Interest | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const first_name = text(b.first_name, MAX_LENGTH.first_name);
  const last_name = text(b.last_name, MAX_LENGTH.last_name);
  const phone = text(b.phone, MAX_LENGTH.phone);
  const sport = text(b.sport, MAX_LENGTH.sport);
  const city = text(b.city, MAX_LENGTH.city);
  const age = Number(b.age);
  const hasClub = b.club != null && b.club !== '';
  const club = hasClub ? text(b.club, MAX_LENGTH.club) : null;

  if (!first_name || !last_name || !phone || !sport || !city) return 'Missing or invalid required fields';
  if (!PHONE_RE.test(phone)) return 'Invalid phone number';
  if (!Number.isInteger(age) || age < 5 || age > 120) return 'Invalid age';
  if (hasClub && club === null) return 'Invalid club';
  return { first_name, last_name, phone, age, sport, city, club };
}

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS player_interests (
      id SERIAL PRIMARY KEY,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      phone VARCHAR(20) NOT NULL,
      age INTEGER NOT NULL,
      sport VARCHAR(20) NOT NULL,
      city VARCHAR(100) NOT NULL,
      club VARCHAR(200),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  // Public form: browsers may POST without credentials; nothing else is shared cross-origin.
  response.setHeader('Access-Control-Allow-Origin', process.env.INTEREST_ALLOWED_ORIGIN || '*');
  response.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  response.setHeader('Vary', 'Origin');

  if (request.method === 'OPTIONS') {
    return response.status(204).end();
  }

  if (request.method === 'GET') {
    const adminToken = process.env.INTEREST_ADMIN_TOKEN;
    if (!adminToken) {
      return response.status(403).json({ error: 'Listing disabled' });
    }
    if (!tokenMatches(request.headers.authorization, adminToken)) {
      return response.status(401).json({ error: 'Unauthorized' });
    }
    try {
      await ensureTable();
      const result = await sql`SELECT * FROM player_interests ORDER BY created_at DESC;`;
      response.setHeader('Cache-Control', 'no-store');
      return response.status(200).json(result.rows);
    } catch (error) {
      console.error('Database error:', error);
      return response.status(500).json({ error: 'Database error' });
    }
  }

  if (request.method === 'POST') {
    const parsed = parseInterest(request.body);
    if (typeof parsed === 'string') {
      return response.status(400).json({ error: parsed });
    }
    try {
      await ensureTable();
      const { first_name, last_name, phone, age, sport, city, club } = parsed;
      const result = await sql`
        INSERT INTO player_interests (first_name, last_name, phone, age, sport, city, club)
        VALUES (${first_name}, ${last_name}, ${phone}, ${age}, ${sport}, ${city}, ${club})
        RETURNING id;
      `;
      return response.status(201).json({ success: true, message: 'Interest recorded', id: result.rows[0].id });
    } catch (error) {
      console.error('Database error:', error);
      return response.status(500).json({ error: 'Internal Server Error' });
    }
  }

  response.setHeader('Allow', 'GET, POST, OPTIONS');
  return response.status(405).json({ error: 'Method Not Allowed' });
}
