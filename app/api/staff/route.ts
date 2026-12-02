import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { normalizePhone } from '@/lib/phone';
import { requireManager } from '@/lib/dashboard/require-admin-api';

export async function POST(req: Request) {
    try {
        if (!(await requireManager())) return NextResponse.json({ message: 'No autorizado' }, { status: 403 });
        const { phone, fullName, role, password } = await req.json();
        if (typeof password !== 'string' || password.length < 10) throw new Error('La contraseña debe tener al menos 10 caracteres.');
        if (!['ADMIN', 'MANAGER', 'WAITER', 'KITCHEN'].includes(role || 'WAITER')) throw new Error('Rol inválido.');

        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!
        );

        const phoneClean = normalizePhone(phone);
        if (!phoneClean) throw new Error("Teléfono inválido (característica y número, ej. 223 615 1152).");

        // El teléfono identifica a la persona: no puede estar ya en otra cuenta (cliente o personal).
        // El personal tiene prioridad sobre fichas de clientes con el mismo número; dos del personal, no.
        const { data: taken } = await supabase.from('profiles').select('full_name').eq('tel_norm', phoneClean).eq('is_customer', false).limit(1);
        if (taken?.length) return NextResponse.json({ message: `Ese teléfono ya es de ${taken[0].full_name?.trim() || 'otra persona'}, del personal.` }, { status: 409 });

        // 1. Crear usuario en Auth. El email es interno (solo lo exige Supabase); se ingresa con teléfono + contraseña.
        const { data: authData, error: authError } = await supabase.auth.admin.createUser({
            email: `${phoneClean}@staff.bloom.local`,
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName }
        });

        if (authError) throw authError;

        // 2. Asegurar que en el perfil sea estrictamente PERSONAL (is_customer: false)
        const { error: profileError } = await supabase
            .from('profiles')
            .update({
                full_name: fullName,
                role: role || 'WAITER',
                phone: phoneClean,
                is_customer: false // REGLA DE ORO: Si se crea acá, NO es cliente
            })
            .eq('id', authData.user.id);

        if (profileError) throw profileError;

        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('Error creating staff:', error);
        const msg = /already|registered|exists/i.test(error?.message ?? '') ? 'Ya existe una cuenta con ese teléfono.' : (error?.message ?? 'No se pudo crear.');
        return NextResponse.json({ message: msg }, { status: 500 });
    }
}

/** Teléfono y/o contraseña de alguien del personal (solo encargados). Con ellos entra en /acceso. */
export async function PATCH(req: Request) {
    if (!(await requireManager())) return NextResponse.json({ message: 'No autorizado' }, { status: 403 });
    const { id, phone, password } = await req.json().catch(() => ({}));
    if (typeof id !== 'string' || !id) return NextResponse.json({ message: 'Falta la persona.' }, { status: 400 });
    if (phone === undefined && password === undefined) return NextResponse.json({ message: 'No hay nada para cambiar.' }, { status: 400 });

    const supabase = await createSessionClient();
    const { data: persona } = await supabase.from('profiles').select('id').eq('id', id).eq('is_customer', false).maybeSingle();
    if (!persona) return NextResponse.json({ message: 'Esa persona no es del personal.' }, { status: 404 });

    if (phone !== undefined) {
        const phoneClean = normalizePhone(String(phone ?? ''));
        if (!phoneClean) return NextResponse.json({ message: 'Teléfono inválido (característica y número, ej. 223 615 1152).' }, { status: 400 });
        // El teléfono del personal tiene prioridad sobre fichas de clientes (pueden quedar fichas viejas con el mismo número);
        // lo que no puede pasar es que dos personas del personal compartan teléfono.
        const { data: taken, error: takenError } = await supabase.from('profiles').select('full_name').eq('tel_norm', phoneClean).eq('is_customer', false).neq('id', id).limit(1);
        if (takenError) return NextResponse.json({ message: 'No se pudo revisar el teléfono.' }, { status: 500 });
        if (taken.length) return NextResponse.json({ message: `Ese teléfono ya es de ${taken[0].full_name?.trim() || 'otra persona del equipo'}.` }, { status: 409 });
        const { data, error } = await supabase.from('profiles').update({ phone: phoneClean }).eq('id', id).eq('is_customer', false).select('id');
        if (error || !data.length) return NextResponse.json({ message: 'No se pudo guardar el teléfono.' }, { status: 500 });
    }

    if (password !== undefined) {
        if (typeof password !== 'string' || password.length < 10) return NextResponse.json({ message: 'La contraseña debe tener al menos 10 caracteres.' }, { status: 400 });
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return NextResponse.json({ message: 'El servidor no está configurado.' }, { status: 503 });
        const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
        const { error } = await admin.auth.admin.updateUserById(id, { password });
        if (error) {
            console.error('[staff] contraseña', error.message);
            return NextResponse.json({ message: 'No se pudo cambiar la contraseña.' }, { status: 500 });
        }
    }
    return NextResponse.json({ success: true });
}

export async function DELETE(req: Request) {
    try {
        const manager = await requireManager();
        if (!manager) return NextResponse.json({ message: 'No autorizado' }, { status: 403 });
        const { searchParams } = new URL(req.url);
        const id = searchParams.get('id');

        if (!id) return NextResponse.json({ message: 'ID requerido' }, { status: 400 });
        if (id === manager.id) return NextResponse.json({ message: 'No podés eliminar tu propio usuario.' }, { status: 400 });

        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!
        );

        // Borrar de Auth y de Profiles (vía Cascade)
        const { error } = await supabase.auth.admin.deleteUser(id);
        if (error) throw error;

        return NextResponse.json({ success: true });
    } catch (error: any) {
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}
