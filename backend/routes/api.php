<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\QueueController;

Route::get('/services', [QueueController::class, 'getServices']);
Route::get('/tickets/waiting', [QueueController::class, 'getWaitingTickets']);
Route::post('/tickets', [QueueController::class, 'createTicket']);
Route::get('/tickets/display', [QueueController::class, 'getDisplayInfo']);
Route::get('/tickets/active-calls', [QueueController::class, 'getActiveCalls']);
Route::post('/tickets/{id}/called-success', [QueueController::class, 'markAsCalled']);
Route::post('/counters/call-next', [QueueController::class, 'callNext']);
Route::post('/tickets/{id}/recall', [QueueController::class, 'recall']);
Route::post('/tickets/{id}/complete', [QueueController::class, 'complete']);
Route::post('/tickets/{id}/skip', [QueueController::class, 'skip']);
Route::post('/tickets/reset', [QueueController::class, 'resetQueue']);
