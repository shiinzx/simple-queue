<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Ticket extends Model
{
    use HasFactory;

    protected $fillable = [
        'service_type_id',
        'number',
        'ticket_number',
        'counter_number',
        'status',
        'is_calling',
        'called_at',
        'completed_at'
    ];

    protected $casts = [
        'is_calling' => 'boolean',
        'called_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function serviceType(): BelongsTo
    {
        return $this->belongsTo(ServiceType::class);
    }
}
