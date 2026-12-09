import { describe, expect, it } from "vitest";
import {
  expandDateStreets,
  formatPlace,
  hasHighwayNameMatch,
  mergeRawLists,
  nameOnlyVariant,
  normalizeVi,
  rankPlaces,
  scorePlace,
  splitQueryRegion,
  streetPrefixVariant,
  type NominatimRaw,
  type PlaceSuggestion,
} from "./placeSearch";

function raw(over: Partial<NominatimRaw> & { display_name: string }): NominatimRaw {
  return {
    lat: "10.75",
    lon: "106.64",
    importance: 0.05,
    ...over,
  };
}

describe("normalizeVi", () => {
  it("strips Vietnamese diacritics", () => {
    expect(normalizeVi("Hậu Giang")).toBe("hau giang");
    expect(normalizeVi("Đinh Bộ Lĩnh")).toBe("dinh bo linh");
    expect(normalizeVi("  Nguyễn   Thị Minh Khai ")).toBe("nguyen thi minh khai");
  });
});

describe("formatPlace", () => {
  it("builds name + full detail from a Nominatim street result", () => {
    const p = formatPlace(
      raw({
        lat: "10.7526",
        lon: "106.6535",
        category: "highway",
        type: "secondary",
        display_name: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam",
        address: {
          road: "Đường Hậu Giang",
          suburb: "Phường Bình Tây",
          city: "Thành phố Hồ Chí Minh",
          country: "Việt Nam",
        },
      }),
    );
    expect(p.name).toBe("Đường Hậu Giang");
    expect(p.detail).toBe("Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam");
    expect(p.lat).toBeCloseTo(10.7526);
    expect(p.lng).toBeCloseTo(106.6535);
    /* Nominatim tra ve truong "category" (khong phai "class") — doc
       dung truong nay thi xep hang moi nhan ra duong that. */
    expect(p.cls).toBe("highway");
    expect(p.type).toBe("secondary");
  });

  it("prefers the road name with house number for a precise address", () => {
    const p = formatPlace(
      raw({
        category: "highway",
        display_name: "227 Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh, Việt Nam",
        address: { road: "Đinh Bộ Lĩnh", house_number: "227", suburb: "Phường Bình Thạnh" },
      }),
    );
    expect(p.name).toBe("227 Đinh Bộ Lĩnh");
  });
});

describe("rankPlaces — exact street in HCMC first", () => {
  const hauGiangStreet: PlaceSuggestion = {
    lat: 10.7526,
    lng: 106.6535,
    name: "Đường Hậu Giang",
    detail: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam",
    displayName: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam",
    suburb: "Phường Bình Tây",
    city: "Thành phố Hồ Chí Minh",
    cls: "highway",
    importance: 0.05,
  };
  const hauGiangProvince: PlaceSuggestion = {
    lat: 9.7881,
    lng: 105.639,
    name: "Tỉnh Hậu Giang",
    detail: "Tỉnh Hậu Giang, Việt Nam",
    displayName: "Tỉnh Hậu Giang, Việt Nam",
    cls: "boundary",
    importance: 0.5,
  };
  const hauGiangRiver: PlaceSuggestion = {
    lat: 10.0814,
    lng: 105.7471,
    name: "Sông Hậu",
    detail: "Sông Hậu, Thành phố Cần Thơ, Việt Nam",
    displayName: "Sông Hậu, Thành phố Cần Thơ, Việt Nam",
    cls: "waterway",
    importance: 0.15,
  };

  it("puts the HCMC street first even when the province has higher Nominatim importance", () => {
    const ranked = rankPlaces("Hậu Giang", [hauGiangProvince, hauGiangRiver, hauGiangStreet]);
    expect(ranked[0].name).toBe("Đường Hậu Giang");
    expect(ranked[0].detail).toContain("Thành phố Hồ Chí Minh");
  });

  it("scores an exact name match above a partial match", () => {
    expect(scorePlace("hau giang", hauGiangStreet)).toBeGreaterThan(
      scorePlace("hau giang", hauGiangProvince),
    );
  });

  it("dedupes repeated segments of the same street in the same ward", () => {
    const seg2: PlaceSuggestion = { ...hauGiangStreet, lat: 10.7531, lng: 106.6541 };
    const seg3: PlaceSuggestion = { ...hauGiangStreet, lat: 10.7519, lng: 106.6529 };
    const ranked = rankPlaces("Hậu Giang", [hauGiangStreet, seg2, seg3, hauGiangProvince]);
    expect(ranked.filter((p) => p.name === "Đường Hậu Giang")).toHaveLength(1);
    expect(ranked[0].name).toBe("Đường Hậu Giang");
  });

  it("keeps a real out-of-city result when nothing in HCMC matches", () => {
    const haNoi: PlaceSuggestion = {
      lat: 21.0278,
      lng: 105.8342,
      name: "Hà Nội",
      detail: "Hà Nội, Việt Nam",
      displayName: "Hà Nội, Việt Nam",
      cls: "boundary",
      importance: 0.69,
    };
    const ranked = rankPlaces("Hà Nội", [haNoi]);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].name).toBe("Hà Nội");
  });

  it("puts the city Hà Nội first, not a street of the same name in Hóc Môn", () => {
    const city: PlaceSuggestion = {
      lat: 21.0283,
      lng: 105.854,
      name: "Hà Nội",
      detail: "Hà Nội, Việt Nam",
      displayName: "Hà Nội, Việt Nam",
      cls: "place",
      type: "city",
      placeRank: 12,
      importance: 0.85,
    };
    const street: PlaceSuggestion = {
      lat: 10.8628,
      lng: 106.6109,
      name: "Hà Nội",
      detail: "Hà Nội, Xã Bà Điểm, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Hà Nội, Xã Bà Điểm, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Xã Bà Điểm",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "residential",
      placeRank: 26,
      importance: 0.05,
    };
    const ref = { lat: 10.7769, lng: 106.7009 };
    const ranked = rankPlaces("Hà Nội", [street, city], ref);
    expect(ranked[0].detail).toBe("Hà Nội, Việt Nam");
  });

  it("names an airport by its own name, not by its access road", () => {
    const p = formatPlace(
      raw({
        category: "aeroway",
        type: "aerodrome",
        place_rank: 30,
        importance: 0.52,
        display_name:
          "Sân bay quốc tế Tân Sơn Nhất, Hẻm 52 Huỳnh Văn Nghệ, Phường Tân Sơn, Thành phố Hồ Chí Minh, Việt Nam",
        address: {
          aeroway: "Sân bay quốc tế Tân Sơn Nhất",
          road: "Hẻm 52 Huỳnh Văn Nghệ",
          suburb: "Phường Tân Sơn",
          city: "Thành phố Hồ Chí Minh",
        },
      }),
    );
    expect(p.name).toBe("Sân bay quốc tế Tân Sơn Nhất, Hẻm 52 Huỳnh Văn Nghệ");
    const airport: PlaceSuggestion = p;
    const busStop: PlaceSuggestion = {
      lat: 10.8112,
      lng: 106.6536,
      name: "Ga đến T3 (Tầng 1)",
      detail:
        "Nhà ga T3 Sân bay Tân Sơn Nhất, Ga đến T3 (Tầng 1), Phường Tân Sơn Nhất, Thành phố Hồ Chí Minh, Việt Nam",
      displayName:
        "Nhà ga T3 Sân bay Tân Sơn Nhất, Ga đến T3 (Tầng 1), Phường Tân Sơn Nhất, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Tân Sơn Nhất",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "bus_stop",
      placeRank: 30,
      importance: 0,
    };
    const ranked = rankPlaces("Sân bay Tân Sơn Nhất", [busStop, airport], { lat: 10.7769, lng: 106.7009 });
    expect(ranked[0].name).toContain("Sân bay quốc tế Tân Sơn Nhất");
  });

  it("puts an exact house-number address above the plain street", () => {
    const house: PlaceSuggestion = {
      lat: 10.8151,
      lng: 106.7104,
      name: "227 Đinh Bộ Lĩnh",
      detail: "227 Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "227 Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Bình Thạnh",
      city: "Thành phố Hồ Chí Minh",
      cls: "place",
      type: "house",
      placeRank: 30,
      importance: 0.05,
    };
    const street: PlaceSuggestion = {
      lat: 10.8046,
      lng: 106.7095,
      name: "Đường Đinh Bộ Lĩnh",
      detail: "Đường Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Đường Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Bình Thạnh",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "primary",
      placeRank: 26,
      importance: 0.05,
    };
    const ranked = rankPlaces("227 Đinh Bộ Lĩnh", [street, house]);
    expect(ranked[0].name).toBe("227 Đinh Bộ Lĩnh");
  });

  it("prefers the main (secondary) stretch of a street over a small tertiary namesake elsewhere", () => {
    const main: PlaceSuggestion = {
      lat: 10.7469,
      lng: 106.6304,
      name: "Hậu Giang",
      detail: "Hậu Giang, Phường Phú Lâm, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Hậu Giang, Phường Phú Lâm, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Phú Lâm",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "secondary",
      importance: 0.05,
    };
    const small: PlaceSuggestion = {
      lat: 10.8079,
      lng: 106.6631,
      name: "Hậu Giang",
      detail: "Hậu Giang, Phường Tân Sơn Nhất, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Hậu Giang, Phường Tân Sơn Nhất, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Tân Sơn Nhất",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "tertiary",
      importance: 0.05,
    };
    const ranked = rankPlaces("Hậu Giang", [small, main]);
    expect(ranked[0].detail).toContain("Phú Lâm");
  });

  it("treats 'Đinh Bộ Lĩnh' as an exact match for 'Đường Đinh Bộ Lĩnh' and lets proximity break the tie", () => {
    const binhThanh: PlaceSuggestion = {
      lat: 10.8151,
      lng: 106.7104,
      name: "Đường Đinh Bộ Lĩnh",
      detail: "Đường Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Đường Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Bình Thạnh",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "primary",
      importance: 0.05,
    };
    const thuDauMot: PlaceSuggestion = {
      lat: 10.9791,
      lng: 106.6519,
      name: "Đinh Bộ Lĩnh",
      detail: "Đinh Bộ Lĩnh, Phường Thủ Dầu Một, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Đinh Bộ Lĩnh, Phường Thủ Dầu Một, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Thủ Dầu Một",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "primary",
      importance: 0.05,
    };
    /* Khong co tam ban do thi 2 duong hoa diem (ten + cap duong nhu
       nhau) — co tam o trung tam TP.HCM thi duong Binh Thanh (gan
       hon) thang. */
    const ref = { lat: 10.7769, lng: 106.7009 };
    const ranked = rankPlaces("Đinh Bộ Lĩnh", [thuDauMot, binhThanh], ref);
    expect(ranked[0].detail).toContain("Bình Thạnh");
    /* "Đường Đinh Bộ Lĩnh" duoc tinh la trung khop chinh xac chu
       khong chi la cum tu chua ten duong. */
    expect(scorePlace("dinh bo linh", binhThanh)).toBeGreaterThanOrEqual(100);
  });

  it("ranks a POI with an exact name above a bus stop with the same name", () => {
    const market: PlaceSuggestion = {
      lat: 10.7725,
      lng: 106.698,
      name: "Chợ Bến Thành",
      detail: "Chợ Bến Thành, Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Chợ Bến Thành, Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Bến Thành",
      city: "Thành phố Hồ Chí Minh",
      cls: "amenity",
      type: "marketplace",
      importance: 0.39,
    };
    const stop: PlaceSuggestion = {
      lat: 10.7724,
      lng: 106.6979,
      name: "Chợ Bến Thành",
      detail: "Chợ Bến Thành, Đường Lê Lợi, Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Chợ Bến Thành, Đường Lê Lợi, Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường Bến Thành",
      city: "Thành phố Hồ Chí Minh",
      cls: "highway",
      type: "bus_stop",
      importance: 0,
    };
    const ranked = rankPlaces("Chợ Bến Thành", [stop, market]);
    expect(ranked[0].cls).toBe("amenity");
  });
});

describe("rankPlaces — vung trong cau tim (08/12/2026)", () => {
  /* Tai hien dung ca nguoi dung gap: go "Duong Nguyen Trai, Ha Noi"
     thi tiem "Banh mi Ha Noi" o 563A Nguyen Trai, TP.HCM len dau,
     trong khi 4 duong Nguyen Trai dung o Ha Noi nam duoi. Web co du
     lieu dung nhung xep sai — ten tiem chua ten vung khong duoc thang
     dia chi that su o vung do. */
  const hcmShop: PlaceSuggestion = {
    lat: 10.752,
    lng: 106.665,
    name: "Bánh mì Hà Nội, 563A Nguyễn Trãi",
    detail: "Bánh mì Hà Nội, 563A Nguyễn Trãi, Phường 8, Quận 5, Thành phố Hồ Chí Minh, Việt Nam",
    displayName: "Bánh mì Hà Nội, 563A Nguyễn Trãi, Phường 8, Quận 5, Thành phố Hồ Chí Minh, Việt Nam",
    suburb: "Phường 8",
    cityDistrict: "Quận 5",
    city: "Thành phố Hồ Chí Minh",
    cls: "shop",
    importance: 0.3,
  };
  const hanoiStreet = (suburb: string, district: string): PlaceSuggestion => ({
    lat: 21.0,
    lng: 105.8,
    name: "Đường Nguyễn Trãi",
    detail: `Đường Nguyễn Trãi, ${suburb}, ${district}, Hà Nội, Việt Nam`,
    displayName: `Đường Nguyễn Trãi, ${suburb}, ${district}, Hà Nội, Việt Nam`,
    suburb,
    cityDistrict: district,
    city: "Hà Nội",
    cls: "highway",
    type: "secondary",
    importance: 0.05,
  });

  it("puts a Hanoi street first for 'Đường Nguyễn Trãi, Hà Nội', above the HCMC shop named after Hanoi", () => {
    const ranked = rankPlaces("Đường Nguyễn Trãi, Hà Nội", [
      hcmShop,
      hanoiStreet("Phường Thanh Xuân Bắc", "Quận Thanh Xuân"),
      hanoiStreet("Phường Thượng Đình", "Quận Thanh Xuân"),
      hanoiStreet("Phường Khương Trung", "Quận Thanh Xuân"),
      hanoiStreet("Phường Nhân Chính", "Quận Thanh Xuân"),
    ]);
    expect(ranked[0].detail).toContain("Hà Nội");
    expect(ranked[0].detail).not.toContain("Thành phố Hồ Chí Minh");
    expect(ranked.slice(0, 4).every((p) => p.detail.includes("Hà Nội"))).toBe(true);
    expect(ranked.findIndex((p) => p.name.startsWith("Bánh mì"))).toBe(4);
  });

  it("scores an address-city match above a name match for the same query", () => {
    const street = hanoiStreet("Phường Thanh Xuân Bắc", "Quận Thanh Xuân");
    expect(scorePlace("duong nguyen trai ha noi", street)).toBeGreaterThan(
      scorePlace("duong nguyen trai ha noi", hcmShop),
    );
  });

  it("splits the region off the end of the query, but not a street literally named after a city", () => {
    expect(splitQueryRegion("duong nguyen trai ha noi")).toEqual({
      namePart: "duong nguyen trai",
      regionHint: "ha noi",
    });
    expect(splitQueryRegion("ha noi")).toEqual({ namePart: "", regionHint: "ha noi" });
    /* "Duong Ha Noi" la ten duong (o Hoc Mon), khong phai duong + vung. */
    expect(splitQueryRegion("duong ha noi")).toEqual({ namePart: "duong ha noi", regionHint: null });
    expect(splitQueryRegion("nguyen trai tp hcm")).toEqual({
      namePart: "nguyen trai",
      regionHint: "ho chi minh",
    });
  });
});

describe("expandDateStreets — ten duong kieu ngay (08/12/2026)", () => {
  it("expands date-style street names", () => {
    expect(expandDateStreets("Hẻm 51 đường 3/2, Cần Thơ")).toBe("Hẻm 51 đường 3 Tháng 2, Cần Thơ");
    expect(expandDateStreets("Đường 30/4, Quận 1")).toBe("Đường 30 Tháng 4, Quận 1");
    expect(expandDateStreets("Phố 2/9, Đà Nẵng")).toBe("Phố 2 Tháng 9, Đà Nẵng");
    expect(expandDateStreets("Hẻm 51, 3/2, Cần Thơ")).toBe("Hẻm 51, 3 Tháng 2, Cần Thơ");
  });

  it("leaves house numbers like 51/2 alone", () => {
    expect(expandDateStreets("51/2 Nguyễn Trãi")).toBe("51/2 Nguyễn Trãi");
    expect(expandDateStreets("Số 51/2 Nguyễn Trãi")).toBe("Số 51/2 Nguyễn Trãi");
    expect(expandDateStreets("Đường 3 Tháng 2, Cần Thơ")).toBe("Đường 3 Tháng 2, Cần Thơ");
  });

  it("finds the alley when the user types the short spelling", () => {
    const alley: PlaceSuggestion = {
      lat: 10.0343,
      lng: 105.7679,
      name: "Hẻm 51 đường 3 Tháng 2",
      detail: "Hẻm 51 đường 3 Tháng 2, Phường Hưng Lợi, Quận Ninh Kiều, Thành phố Cần Thơ, Việt Nam",
      displayName: "Hẻm 51 đường 3 Tháng 2, Phường Hưng Lợi, Quận Ninh Kiều, Thành phố Cần Thơ, Việt Nam",
      suburb: "Phường Hưng Lợi",
      cityDistrict: "Quận Ninh Kiều",
      city: "Thành phố Cần Thơ",
      cls: "highway",
      type: "residential",
      importance: 0.05,
    };
    const ranked = rankPlaces("Hẻm 51 đường 3/2, Cần Thơ", [alley]);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].name).toBe("Hẻm 51 đường 3 Tháng 2");
  });
});

describe("tim kiem khong phu thuoc cach go (09/12/2026)", () => {
  /* Tai hien dung ca nguoi dung gap: go "Nguyen Trai, Ha Noi" (thieu
     chu "Duong") thi Nominatim chi tra tuong dai cung ten + tiem banh
     o TP.HCM, khong tra duong Nguyen Trai o Ha Noi; go "Nha hat Lon
     Ha Noi" thi Nominatim tra 0 ket qua (trong khi go rieng "Nha hat
     Lon" thi ra dung Nha hat Lon Ha Noi). */

  it("streetPrefixVariant adds 'Đường' to a bare street name, not to a place or a name that already has a prefix", () => {
    expect(streetPrefixVariant("Nguyễn Trãi, Hà Nội")).toBe("Đường Nguyễn Trãi, Hà Nội");
    expect(streetPrefixVariant("Nguyễn Trãi")).toBe("Đường Nguyễn Trãi");
    expect(streetPrefixVariant("Lê Lợi, Hà Nội")).toBe("Đường Lê Lợi, Hà Nội");
    expect(streetPrefixVariant("Đường Nguyễn Trãi, Hà Nội")).toBeNull();
    expect(streetPrefixVariant("Phố Tràng Tiền, Hà Nội")).toBeNull();
    expect(streetPrefixVariant("Hẻm 51 đường 3/2, Cần Thơ")).toBeNull();
    expect(streetPrefixVariant("Chợ Bến Thành")).toBeNull();
    expect(streetPrefixVariant("Nhà hát Lớn Hà Nội")).toBeNull();
    expect(streetPrefixVariant("51 Nguyễn Trãi, Hà Nội")).toBeNull();
  });

  it("nameOnlyVariant drops the region tail so a POI name can be searched on its own", () => {
    expect(nameOnlyVariant("Nhà hát Lớn Hà Nội")).toBe("Nhà hát Lớn");
    expect(nameOnlyVariant("Nhà hát Lớn, Hà Nội")).toBe("Nhà hát Lớn");
    expect(nameOnlyVariant("Chợ Bến Thành, Quận 1")).toBe("Chợ Bến Thành");
    expect(nameOnlyVariant("Hà Nội")).toBeNull();
    expect(nameOnlyVariant("Nguyễn Trãi")).toBeNull();
    expect(nameOnlyVariant("Chợ Bến Thành")).toBeNull();
  });

  it("hasHighwayNameMatch is false when Nominatim returns only the monument and the shop", () => {
    const monument = raw({
      lat: "20.9789",
      lon: "105.7846",
      category: "historic",
      type: "monument",
      importance: 0.00007,
      display_name: "Nguyễn Trãi, Đường Phùng Hưng, Phường Hà Đông, Thành phố Hà Nội, 12123, Việt Nam",
      address: { road: "Đường Phùng Hưng", suburb: "Phường Hà Đông", city: "Thành phố Hà Nội" },
    });
    const shop = raw({
      lat: "10.752",
      lon: "106.665",
      category: "shop",
      type: "bakery",
      importance: 0.3,
      display_name: "Bánh mì Hà Nội, 563A, Đường Nguyễn Trãi, Phường 8, Quận 5, Thành phố Hồ Chí Minh, Việt Nam",
      address: { shop: "Bánh mì Hà Nội", road: "Đường Nguyễn Trãi", suburb: "Phường 8", city: "Thành phố Hồ Chí Minh" },
    });
    expect(hasHighwayNameMatch([monument, shop], "Nguyễn Trãi, Hà Nội")).toBe(false);
    const street = raw({
      lat: "20.9869",
      lon: "105.7971",
      category: "highway",
      type: "trunk",
      importance: 0.37,
      display_name: "Đường Nguyễn Trãi, Phường Thanh Xuân, Hà Nội, Việt Nam",
      address: { road: "Đường Nguyễn Trãi", suburb: "Phường Thanh Xuân", city: "Hà Nội" },
    });
    expect(hasHighwayNameMatch([monument, shop, street], "Nguyễn Trãi, Hà Nội")).toBe(true);
    const busStop = raw({
      lat: "20.9869",
      lon: "105.7971",
      category: "highway",
      type: "bus_stop",
      importance: 0,
      display_name: "Đường Nguyễn Trãi, Phường Thanh Xuân, Hà Nội, Việt Nam",
      address: { road: "Đường Nguyễn Trãi", suburb: "Phường Thanh Xuân", city: "Hà Nội" },
    });
    expect(hasHighwayNameMatch([busStop], "Nguyễn Trãi, Hà Nội")).toBe(false);
  });

  it("mergeRawLists dedupes the same coordinates returned by two variant queries", () => {
    const a = raw({ lat: "20.9869", lon: "105.7971", display_name: "Đường Nguyễn Trãi, Hà Nội, Việt Nam" });
    const b = raw({ lat: "20.9869", lon: "105.7971", display_name: "Đường Nguyễn Trãi, Hà Nội, Việt Nam" });
    const c = raw({ lat: "20.9789", lon: "105.7846", display_name: "Nguyễn Trãi, Hà Nội, Việt Nam" });
    expect(mergeRawLists([a, c], [b])).toHaveLength(2);
  });

  it("ranks the Hanoi street first for 'Nguyễn Trãi, Hà Nội' once the 'Đường' variant results are merged in", () => {
    const monument: PlaceSuggestion = {
      lat: 20.9789,
      lng: 105.7846,
      name: "Đường Phùng Hưng",
      detail: "Nguyễn Trãi, Đường Phùng Hưng, Phường Hà Đông, Thành phố Hà Nội, 12123, Việt Nam",
      displayName: "Nguyễn Trãi, Đường Phùng Hưng, Phường Hà Đông, Thành phố Hà Nội, 12123, Việt Nam",
      suburb: "Phường Hà Đông",
      city: "Thành phố Hà Nội",
      cls: "historic",
      type: "monument",
      importance: 0.00007,
    };
    const shop: PlaceSuggestion = {
      lat: 10.752,
      lng: 106.665,
      name: "Bánh mì Hà Nội, 563A Nguyễn Trãi",
      detail: "Bánh mì Hà Nội, 563A Nguyễn Trãi, Phường 8, Quận 5, Thành phố Hồ Chí Minh, Việt Nam",
      displayName: "Bánh mì Hà Nội, 563A Nguyễn Trãi, Phường 8, Quận 5, Thành phố Hồ Chí Minh, Việt Nam",
      suburb: "Phường 8",
      cityDistrict: "Quận 5",
      city: "Thành phố Hồ Chí Minh",
      cls: "shop",
      importance: 0.3,
    };
    const street = (suburb: string): PlaceSuggestion => ({
      lat: 21.0,
      lng: 105.8,
      name: "Đường Nguyễn Trãi",
      detail: `Đường Nguyễn Trãi, ${suburb}, Hà Nội, Việt Nam`,
      displayName: `Đường Nguyễn Trãi, ${suburb}, Hà Nội, Việt Nam`,
      suburb,
      city: "Hà Nội",
      cls: "highway",
      type: "trunk",
      importance: 0.37,
    });
    const ranked = rankPlaces("Nguyễn Trãi, Hà Nội", [
      monument,
      shop,
      street("Phường Thanh Xuân"),
      street("Phường Thượng Đình"),
      street("Phường Khương Trung"),
      street("Phường Nhân Chính"),
    ]);
    expect(ranked[0].name).toBe("Đường Nguyễn Trãi");
    expect(ranked[0].detail).toContain("Hà Nội");
    expect(ranked.slice(0, 4).every((p) => p.detail.includes("Hà Nội"))).toBe(true);
  });

  it("ranks the Hanoi Opera House first for 'Nhà hát Lớn Hà Nội' once the name-only results are in", () => {
    const opera: PlaceSuggestion = {
      lat: 21.0245,
      lng: 105.8559,
      name: "Nhà hát Lớn, Phố Tràng Tiền",
      detail: "Nhà hát Lớn, 1A, Phố Tràng Tiền, Phường Cửa Nam, Thành phố Hà Nội, 11018, Việt Nam",
      displayName: "Nhà hát Lớn, 1A, Phố Tràng Tiền, Phường Cửa Nam, Thành phố Hà Nội, 11018, Việt Nam",
      suburb: "Phường Cửa Nam",
      city: "Thành phố Hà Nội",
      cls: "amenity",
      type: "theatre",
      importance: 0.4,
    };
    const hcmTheatre: PlaceSuggestion = {
      lat: 10.7765,
      lng: 106.7035,
      name: "Nhà hát Thành phố, Công trường Lam Sơn",
      detail: "Nhà hát Thành phố, 7, Công trường Lam Sơn, Phường Sài Gòn, Thành phố Hồ Chí Minh, 71006, Việt Nam",
      displayName: "Nhà hát Thành phố, 7, Công trường Lam Sơn, Phường Sài Gòn, Thành phố Hồ Chí Minh, 71006, Việt Nam",
      suburb: "Phường Sài Gòn",
      city: "Thành phố Hồ Chí Minh",
      cls: "amenity",
      type: "theatre",
      importance: 0.35,
    };
    const ranked = rankPlaces("Nhà hát Lớn Hà Nội", [hcmTheatre, opera]);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].name).toContain("Nhà hát Lớn");
    expect(ranked[0].detail).toContain("Hà Nội");
  });
});
