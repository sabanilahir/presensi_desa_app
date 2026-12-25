import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requireAdmin } from "@/lib/admin-auth";
import { queryAttendanceReports } from "@/lib/reports";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "xlsx";

  const rows = await queryAttendanceReports({
    startDate: searchParams.get("startDate") || undefined,
    endDate: searchParams.get("endDate") || undefined,
    userId: searchParams.get("userId") || undefined,
    category: searchParams.get("category") || undefined,
    verificationStatus: searchParams.get("verificationStatus") || undefined,
  });

  if (format === "csv") {
    const header = [
      "Tanggal",
      "NIP/NIK",
      "Nama Perangkat",
      "Jabatan",
      "Tipe",
      "Jam (WIB)",
      "Status Waktu",
      "Kategori Lokasi",
      "Jarak dari Kantor",
      "Alamat Terbaca",
      "Keterangan Kegiatan",
      "Latitude",
      "Longitude",
      "Link Google Maps",
      "Akurasi GPS (m)",
      "Mode Offline",
      "Status Audit",
    ];

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "").replaceAll('"', '""');
      return `"${s}"`;
    };

    const lines = [
      header.map(escapeCsv).join(","),
      ...rows.map((r) =>
        [
          r.attendance_date,
          r.nip_nik,
          r.full_name,
          r.jabatan,
          r.check_type === "check_in" ? "Masuk" : "Pulang",
          r.time_wib,
          r.punctuality_status,
          r.location_category === "di_kantor" ? "Di Kantor" : "Dinas Luar",
          r.distance_label,
          r.address_text || "-",
          r.activity_note || "-",
          r.latitude.toFixed(6),
          r.longitude.toFixed(6),
          r.maps_url,
          Math.round(r.accuracy_meters),
          r.is_offline_sync ? "Offline Sync" : "Online",
          r.verification_status,
        ]
          .map(escapeCsv)
          .join(",")
      ),
    ];

    const csvContent = "\uFEFF" + lines.join("\r\n");
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="laporan-presensi-kelurahan.csv"`,
      },
    });
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Laporan Presensi");

  sheet.columns = [
    { header: "Tanggal", key: "date", width: 13 },
    { header: "NIP / NIK", key: "nip", width: 22 },
    { header: "Nama Perangkat", key: "name", width: 24 },
    { header: "Jabatan", key: "jabatan", width: 24 },
    { header: "Tipe", key: "type", width: 10 },
    { header: "Jam (WIB)", key: "time", width: 12 },
    { header: "Status Waktu", key: "punctuality", width: 16 },
    { header: "Kategori Lokasi", key: "category", width: 15 },
    { header: "Jarak Kantor", key: "distance", width: 14 },
    { header: "Alamat Terbaca", key: "address", width: 34 },
    { header: "Keterangan Kegiatan", key: "note", width: 34 },
    { header: "Koordinat (Lat, Lng)", key: "coords", width: 24 },
    { header: "Link Google Maps", key: "maps", width: 36 },
    { header: "Status Audit", key: "audit", width: 14 },
  ];

  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F766E" },
  };

  for (const r of rows) {
    const addedRow = sheet.addRow({
      date: r.attendance_date,
      nip: r.nip_nik,
      name: r.full_name,
      jabatan: r.jabatan,
      type: r.check_type === "check_in" ? "Masuk" : "Pulang",
      time: `${r.time_wib}${r.is_offline_sync ? " (Offline)" : ""}`,
      punctuality:
        r.punctuality_status === "terlambat"
          ? `Terlambat (${r.late_minutes} mnt)`
          : r.punctuality_status === "tepat_waktu"
          ? "Tepat Waktu"
          : r.punctuality_status === "pulang_cepat"
          ? "Pulang Cepat"
          : "Normal",
      category: r.location_category === "di_kantor" ? "Di Kantor" : "Dinas Luar",
      distance: r.distance_label,
      address: r.address_text || "-",
      note: r.activity_note || "-",
      coords: `${r.latitude.toFixed(6)}, ${r.longitude.toFixed(6)}`,
      maps: { text: "Buka Peta Lokasi", hyperlink: r.maps_url },
      audit: r.needs_review ? `Flagged: ${r.anomaly_reason || "Cek"}` : r.verification_status,
    });
    const mapsCell = addedRow.getCell("maps");
    mapsCell.font = { color: { argb: "FF0369A1" }, underline: true };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="laporan-presensi-kelurahan.xlsx"`,
    },
  });
}
