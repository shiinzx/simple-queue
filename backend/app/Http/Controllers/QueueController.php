<?php

namespace App\Http\Controllers;

use App\Models\ServiceType;
use App\Models\Ticket;
use Illuminate\Http\Request;
use Carbon\Carbon;

class QueueController extends Controller
{
    /**
     * Get all services with their waiting tickets count.
     */
    public function getServices()
    {
        $services = ServiceType::all()->map(function ($service) {
            $waitingCount = Ticket::where('service_type_id', $service->id)
                ->where('status', 'waiting')
                ->count();
                
            $lastTicket = Ticket::where('service_type_id', $service->id)
                ->orderBy('number', 'desc')
                ->first();

            return [
                'id' => $service->id,
                'name' => $service->name,
                'prefix' => $service->prefix,
                'description' => $service->description,
                'waiting_count' => $waitingCount,
                'last_ticket_number' => $lastTicket ? $lastTicket->ticket_number : null,
            ];
        });

        return response()->json($services);
    }

    /**
     * Get the list of waiting tickets for a specific service.
     */
    public function getWaitingTickets(Request $request)
    {
        $request->validate([
            'service_type_id' => 'required|exists:service_types,id',
        ]);

        $tickets = Ticket::where('service_type_id', $request->service_type_id)
            ->where('status', 'waiting')
            ->orderBy('number', 'asc')
            ->get();

        return response()->json($tickets);
    }

    /**
     * Customer issues a new ticket.
     */
    public function createTicket(Request $request)
    {
        $request->validate([
            'service_type_id' => 'required|exists:service_types,id',
        ]);

        $service = ServiceType::findOrFail($request->service_type_id);

        // Get max ticket number for today to reset daily, or overall.
        // Let's reset daily for a realistic queue system.
        $today = Carbon::today();
        $lastTicket = Ticket::where('service_type_id', $service->id)
            ->whereDate('created_at', $today)
            ->orderBy('number', 'desc')
            ->first();

        $nextNumber = $lastTicket ? $lastTicket->number + 1 : 1;
        $ticketNumber = $service->prefix . '-' . str_pad($nextNumber, 3, '0', STR_PAD_LEFT);

        $ticket = Ticket::create([
            'service_type_id' => $service->id,
            'number' => $nextNumber,
            'ticket_number' => $ticketNumber,
            'status' => 'waiting',
            'is_calling' => false,
        ]);

        // Load service type relationship
        $ticket->load('serviceType');

        return response()->json([
            'message' => 'Tiket berhasil dibuat',
            'ticket' => $ticket
        ], 201);
    }

    /**
     * Get active calls and counter display info.
     */
    public function getDisplayInfo()
    {
        // Get active tickets being served at each counter (distinct counters)
        // Group by counter_number and get the latest ticket for each counter
        $counters = Ticket::whereNotNull('counter_number')
            ->whereIn('status', ['calling', 'serving'])
            ->orderBy('updated_at', 'desc')
            ->get()
            ->unique('counter_number')
            ->values();

        // Get the single last called ticket overall
        $lastCalled = Ticket::whereNotNull('called_at')
            ->whereIn('status', ['calling', 'serving'])
            ->orderBy('called_at', 'desc')
            ->first();

        if ($lastCalled) {
            $lastCalled->load('serviceType');
        }

        return response()->json([
            'counters' => $counters,
            'last_called' => $lastCalled
        ]);
    }

    /**
     * Get tickets currently triggering a voice call on display screens.
     */
    public function getActiveCalls()
    {
        $calls = Ticket::where('is_calling', true)
            ->with('serviceType')
            ->orderBy('called_at', 'asc')
            ->get();

        return response()->json($calls);
    }

    /**
     * Mark a ticket call as completed on the display screen.
     */
    public function markAsCalled($id)
    {
        $ticket = Ticket::findOrFail($id);
        $ticket->update([
            'is_calling' => false,
            'status' => 'serving' // Transition from calling to serving after display processes it
        ]);

        return response()->json([
            'message' => 'Panggilan tiket berhasil diproses',
            'ticket' => $ticket
        ]);
    }

    /**
     * Call the next ticket for a specific counter.
     */
    public function callNext(Request $request)
    {
        $request->validate([
            'counter_number' => 'required|integer',
            'service_type_id' => 'required|exists:service_types,id',
        ]);

        // If this counter has any ticket currently 'serving' or 'calling', complete it first automatically or require completion.
        // Let's complete it automatically to make the flow smooth.
        Ticket::where('counter_number', $request->counter_number)
            ->whereIn('status', ['calling', 'serving'])
            ->update([
                'status' => 'completed',
                'is_calling' => false,
                'completed_at' => Carbon::now()
            ]);

        // Find the next waiting ticket for this service type
        $nextTicket = Ticket::where('service_type_id', $request->service_type_id)
            ->where('status', 'waiting')
            ->orderBy('number', 'asc')
            ->first();

        if (!$nextTicket) {
            return response()->json([
                'message' => 'Antrean kosong untuk layanan ini.'
            ], 404);
        }

        $nextTicket->update([
            'status' => 'calling',
            'counter_number' => $request->counter_number,
            'is_calling' => true,
            'called_at' => Carbon::now()
        ]);

        $nextTicket->load('serviceType');

        return response()->json([
            'message' => 'Memanggil antrean berikutnya',
            'ticket' => $nextTicket
        ]);
    }

    /**
     * Recall a ticket.
     */
    public function recall($id)
    {
        $ticket = Ticket::findOrFail($id);
        
        $ticket->update([
            'status' => 'calling',
            'is_calling' => true,
            'called_at' => Carbon::now()
        ]);

        $ticket->load('serviceType');

        return response()->json([
            'message' => 'Memanggil ulang tiket',
            'ticket' => $ticket
        ]);
    }

    /**
     * Mark ticket as completed.
     */
    public function complete($id)
    {
        $ticket = Ticket::findOrFail($id);
        
        $ticket->update([
            'status' => 'completed',
            'is_calling' => false,
            'completed_at' => Carbon::now()
        ]);

        return response()->json([
            'message' => 'Layanan tiket selesai',
            'ticket' => $ticket
        ]);
    }

    /**
     * Mark ticket as skipped.
     */
    public function skip($id)
    {
        $ticket = Ticket::findOrFail($id);
        
        $ticket->update([
            'status' => 'skipped',
            'is_calling' => false
        ]);

        return response()->json([
            'message' => 'Tiket dilewati',
            'ticket' => $ticket
        ]);
    }

    /**
     * Reset all tickets in the system.
     */
    public function resetQueue()
    {
        Ticket::truncate();

        return response()->json([
            'message' => 'Sistem antrean berhasil di-reset'
        ]);
    }
}
