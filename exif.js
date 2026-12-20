(function () {
  function readAscii(view, start, length) {
    let text = "";
    for (let i = 0; i < length; i += 1) {
      const code = view.getUint8(start + i);
      if (!code) break;
      text += String.fromCharCode(code);
    }
    return text.trim();
  }

  function readValue(view, tiff, little, type, count, valueOffset) {
    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1;
    const byteLength = typeSize * count;
    const start = byteLength > 4 ? tiff + valueOffset : valueOffset;
    if (start < 0 || start + byteLength > view.byteLength) return null;
    if (type === 2) return readAscii(view, start, count);
    const values = [];
    for (let i = 0; i < count; i += 1) {
      const at = start + i * typeSize;
      if (type === 3) values.push(view.getUint16(at, little));
      else if (type === 4) values.push(view.getUint32(at, little));
      else if (type === 9) values.push(view.getInt32(at, little));
      else if (type === 5 || type === 10) {
        const num = type === 10 ? view.getInt32(at, little) : view.getUint32(at, little);
        const den = type === 10 ? view.getInt32(at + 4, little) : view.getUint32(at + 4, little);
        values.push(den ? num / den : 0);
      } else values.push(view.getUint8(at));
    }
    return count === 1 ? values[0] : values;
  }

  function readIfd(view, tiff, little, ifdOffset) {
    const start = tiff + ifdOffset;
    if (start + 2 > view.byteLength) return {};
    const count = view.getUint16(start, little);
    const tags = {};
    for (let i = 0; i < count; i += 1) {
      const entry = start + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      const tag = view.getUint16(entry, little);
      const type = view.getUint16(entry + 2, little);
      const valueCount = view.getUint32(entry + 4, little);
      const valueOffset = byteLength(type, valueCount) > 4 ? view.getUint32(entry + 8, little) : entry + 8;
      tags[tag] = readValue(view, tiff, little, type, valueCount, valueOffset);
    }
    return tags;
  }

  function byteLength(type, count) {
    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1;
    return typeSize * count;
  }

  function findExifTiff(view) {
    if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return -1;
    let offset = 2;
    while (offset + 4 < view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xda || marker === 0xd9) break;
      const size = view.getUint16(offset + 2);
      if (marker === 0xe1 && offset + 10 < view.byteLength) {
        const header = readAscii(view, offset + 4, 4);
        if (header === "Exif") return offset + 10;
      }
      offset += 2 + size;
    }
    return -1;
  }

  function dmsToDecimal(values, ref) {
    if (!values || values.length < 3) return null;
    const decimal = Number(values[0]) + Number(values[1]) / 60 + Number(values[2]) / 3600;
    if (!isFinite(decimal)) return null;
    return ref === "S" || ref === "W" ? -decimal : decimal;
  }

  function formatShutter(value) {
    if (!value || !isFinite(value)) return "";
    if (value >= 1) return (Math.round(value * 10) / 10) + "秒";
    return "1/" + Math.round(1 / value) + "秒";
  }

  function formatAperture(value) {
    if (!value || !isFinite(value)) return "";
    const rounded = Math.round(value * 10) / 10;
    return "f/" + rounded;
  }

  function cameraName(make, model) {
    const maker = String(make || "").trim();
    const body = String(model || "").trim();
    if (maker && body && body.toLowerCase().indexOf(maker.toLowerCase()) === 0) return body;
    return [maker, body].filter(Boolean).join(" ");
  }

  function parseExif(buffer) {
    const view = new DataView(buffer);
    const tiff = findExifTiff(view);
    if (tiff < 0 || tiff + 8 > view.byteLength) return null;
    const endian = view.getUint16(tiff);
    const little = endian === 0x4949;
    if (!little && endian !== 0x4d4d) return null;
    if (view.getUint16(tiff + 2, little) !== 42) return null;
    const ifd0 = readIfd(view, tiff, little, view.getUint32(tiff + 4, little));
    const exif = ifd0[0x8769] ? readIfd(view, tiff, little, ifd0[0x8769]) : {};
    const gps = ifd0[0x8825] ? readIfd(view, tiff, little, ifd0[0x8825]) : {};
    const lat = dmsToDecimal(gps[0x0002], gps[0x0001]);
    const lon = dmsToDecimal(gps[0x0004], gps[0x0003]);
    const info = {
      camera: cameraName(ifd0[0x010f], ifd0[0x0110]),
      lens: String(exif[0xa434] || "").trim(),
      aperture: formatAperture(exif[0x829d]),
      shutter: formatShutter(exif[0x829a]),
      focal: exif[0x920a] ? Math.round(exif[0x920a]) + "mm" : "",
      lat: lat,
      lon: lon,
      place: "",
    };
    if (!info.camera && !info.lens && !info.aperture && !info.shutter && lat == null) return null;
    return info;
  }

  async function reversePlace(lat, lon) {
    const url = "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" +
      encodeURIComponent(lat) + "&longitude=" + encodeURIComponent(lon) + "&localityLanguage=ja";
    const response = await fetch(url);
    if (!response.ok) return "";
    const data = await response.json();
    return [data.principalSubdivision, data.city || data.locality, data.locality]
      .filter(Boolean)
      .filter(function (part, index, list) { return list.indexOf(part) === index; })
      .join(" ");
  }

  function readFileBuffer(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }

  async function readShotInfo(file) {
    if (!file) return null;
    const buffer = await readFileBuffer(file);
    const info = parseExif(buffer);
    if (!info) return null;
    if (info.lat != null && info.lon != null) {
      try {
        info.place = await reversePlace(info.lat, info.lon);
      } catch (error) {
        info.place = "";
      }
    }
    return info;
  }

  function formatShotLines(info) {
    if (!info) return [];
    const lines = [];
    if (info.camera) lines.push("カメラ: " + info.camera);
    if (info.lens) lines.push("レンズ: " + info.lens);
    const exposure = [info.aperture, info.shutter, info.focal].filter(Boolean).join(" ／ ");
    if (exposure) lines.push("露出: " + exposure);
    if (info.place) lines.push("撮影地: " + info.place);
    else if (info.lat != null && info.lon != null) {
      lines.push("撮影地: " + info.lat.toFixed(5) + ", " + info.lon.toFixed(5));
    }
    return lines;
  }

  window.PhotoExif = {
    readShotInfo: readShotInfo,
    formatShotLines: formatShotLines,
    parseExif: parseExif,
  };
})();
