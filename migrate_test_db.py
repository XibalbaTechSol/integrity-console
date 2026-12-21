import asyncio
import asyncpg
import os

async def main():
    conn = await asyncpg.connect('postgresql://integrity:integrity_dev_only@127.0.0.1:5435/integrity_userapi_test')
    migration_dir = 'backend/migrations'
    migration_files = sorted([f for f in os.listdir(migration_dir) if f.endswith('.sql')])
    for f in migration_files:
        with open(os.path.join(migration_dir, f), 'r') as sql_file:
            print(f'Applying {f}...')
            await conn.execute(sql_file.read())
    print('All migrations applied successfully.')
    await conn.close()

if __name__ == '__main__':
    asyncio.run(main())
