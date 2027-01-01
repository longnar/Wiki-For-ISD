const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config();

async function setup() {
    console.log('Starting Database Setup...');
    
    // Connect to MySQL / TiDB Cloud server (using credentials from .env)
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT || 10000),
        ssl: process.env.DB_SSL === 'true'
            ? {
                minVersion: 'TLSv1.2',
                ca: process.env.DB_CA_PATH
                    ? fs.readFileSync(process.env.DB_CA_PATH, 'utf8')
                    : undefined,
                rejectUnauthorized: false
            }
            : undefined
    });

    console.log('Connected to MySQL/TiDB server successfully.');

    // Read db_setup.sql file
    const sqlFile = path.join(__dirname, 'schema', '001_initial_schema.sql');
    if (!fs.existsSync(sqlFile)) {
        throw new Error(`Database setup file not found at: ${sqlFile}`);
    }
    const dbName = process.env.DB_NAME || 'idol_showdown_wiki';
    const sqlContent = fs.readFileSync(sqlFile, 'utf8')
        .replace(/idol_showdown_wiki/g, dbName);

    // Split SQL file contents into separate statements
    // We split by semicolon, excluding lines starting with comments or empty space
    const statements = sqlContent
        .split(';')
        .map(stmt => stmt.trim())
        .filter(stmt => stmt.length > 0);

    console.log(`Found ${statements.length} SQL statements to execute.`);

    for (let i = 0; i < statements.length; i++) {
        const stmt = statements[i];
        // Log short preview of the query
        const preview = stmt.replace(/\s+/g, ' ').substring(0, 60);
        console.log(`[${i + 1}/${statements.length}] Executing: ${preview}...`);
        await connection.query(stmt);
    }

    console.log('==================================================');
    console.log('Database tables successfully initialized and seeded!');
    console.log('==================================================');
    await connection.end();
}

setup().catch(err => {
    console.error('==================================================');
    console.error('Database setup failed!');
    console.error('Details:', err.message);
    console.error('==================================================');
    console.error('Please make sure:');
    console.error('1. Your MySQL server is running.');
    console.error('2. DB credentials in your .env file match your local MySQL configuration.');
    console.error('==================================================');
    process.exit(1);
});
