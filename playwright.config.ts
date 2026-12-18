import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/browser',workers:1,use:{baseURL:'http://127.0.0.1:4200',headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||undefined},webServer:{command:'npx tsx scripts/browser-server.ts',url:'http://127.0.0.1:4200',reuseExistingServer:false,timeout:120000},reporter:'list'});
