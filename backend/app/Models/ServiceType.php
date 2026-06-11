<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ServiceType extends Model
{
    use HasFactory;

    protected $fillable = ['name', 'prefix', 'description'];

    public function tickets(): HasMany
    {
        return $this->hasMany(Ticket::class);
    }
}
