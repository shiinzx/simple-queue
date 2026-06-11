<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // Seed default service types for the queue
        \App\Models\ServiceType::create([
            'name' => 'Customer Service',
            'prefix' => 'CS',
            'description' => 'Layanan Pelanggan & Informasi'
        ]);

        \App\Models\ServiceType::create([
            'name' => 'Teller / Kasir',
            'prefix' => 'T',
            'description' => 'Setor & Tarik Tunai, Pembayaran Mandiri'
        ]);

        \App\Models\ServiceType::create([
            'name' => 'Pembayaran / Billing',
            'prefix' => 'B',
            'description' => 'Pembayaran Tagihan & Konfirmasi'
        ]);
    }
}
