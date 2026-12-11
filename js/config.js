// App-wide settings.
const APP_NAME = 'Love You Foreverr';

// The note categories a parent can tag a note with. "Note" is the default/plain type.
const NOTE_CATEGORIES = ['Note', 'Milestone', 'Special Moment', 'Congratulations', 'Just Because'];

// Supabase project for this app -- separate from any other project's Supabase instance, since
// this holds a different family's private notes/photos. Create a free project at supabase.com,
// then paste its Project URL and "anon/publishable" key below. Never put the service_role key
// here -- this file ships to the browser. Every table it can touch is locked down with Row Level
// Security (see supabase-schema.sql), so the anon key alone can't read/write another family's data.
const SUPABASE_URL = 'YOUR_SUPABASE_PROJECT_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
