/** Isolated, sample-only Developer Navigator Demo. No API calls or application data. Avatar thumbnails are embedded for offline rendering. */
window.PluralBridge = window.PluralBridge || {};

window.PluralBridge.navigatorDemo = (function () {
    const seedObjects = {
        a: { kind: "place", name: "Central Hub" }, b: { kind: "system", name: "The Harbor" }, c: { kind: "system", name: "Harmony" },
        group: { kind: "group", name: "Primaries" }, mommy: { kind: "member", name: "Elizabeth", color: "#397DB2", avatar: "data:image/webp;base64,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" },
        yes: { kind: "member", name: "Carrie Ann", color: "#C05D8E", avatar: "data:image/webp;base64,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" }, circuit: { kind: "member", name: "Heather", color: "#388C70", avatar: "data:image/webp;base64,UklGRhwVAABXRUJQVlA4IBAVAACwUACdASqQAIQAPj0aikMiIaEWi6Y8IAPEoAxUiiEFyY7X3EewvOecl9SnmEc5jzAfuH6vHo6/uPqAf2/qQ/QO8u72UP7X/5vS+wTVqprk+x4NW8v0I+v377+9+2ftP9Y3qEewP9Bv/oA/0D+6edjODyA+GHoCfpv1iP9vytfWn/w/0/wG/sJ1yD6gwLCOL+nDOehFO1TNY9oibXUv+rkHdSnI2vkr8GfBjJtkxCcZOmOYUsNYWdP11X+xmxArFnfcNlARNnKeM1b9yhMHdne9DLVX0G60HK8bBQ/ypfk54PBy+b4cezcc2/1C5ZQxNVgP9en66lXgzePC0M0T/UgzEYZYCGuxLIARMpoVgYuh9y6t26uAOWJGH0yE6L/QxajIUK5xnbpWdQb5sPuL1VOx+q11imrSLEQZ55uXX+012YjufonxwOBWWt5nE1KMG5TTA5EzzEd+Fe4nrHOHhGn2SXUSSWJi5jxbvDvcoZl53ITSJP99z+hWROvmLn7v5WoHCtVcBTOxwTwETl8VZv9hv/tNI/LkhbLF/V83PqWJDqGi7l+tZfy+gHA1e3p1amZb7sQU3JYV8r4LwJ2UdY3uMT92a5XiCPmPCt16WRvu7ddfbTNgu5uUqfJyszWTveoNOnKiHz2FD8MyfP1PYLrWbxc0+VPB/4T6cLPlo8db93wGEUsc854t8iX9IWl+neFmoexvGhmPqtHHE9joyMfH32jLTd5qgcinY35GeXRrW+ZGyA9ZL9hh/08L+VmS5CYE+z4b0ZM0QqXWIB6bhhn0M2Oi7IyQdOg9ojwUTDTE31U5NBd8AKs9AnYNDP+PMgYTV6SfBCgSMoPAKK+pm2aaBbRzVmUSt8aRylzgWIAA/vkTErz4tmU/XsE4jhrDGel6GTKPjWi7lL70zUCBhdseyf9K5wkQ1f7A7u9Y1upkwm6iq+uLGvZHAq+g+Xs3nfn2kEzCWlPqaKh8JVOS2SFseV0WTUxuPLvrJcZxTMZQ+7gLItaneOi5SedPQEhEPt2/pIGbi8hyj0dv95uYCdVLdvg5GucctYh5yp83kg+5plQw8fTqMXaBkmBd0sakmS6Enb/1vpkhPSx2uoYsFsUXWehhOuffPl3pkE6vsB2HqCsRiNxNOH6Z6g6G/6/sBGdQDzyWyXnEqCJKMhUqhOsBalR8G8/D4WQXm16U6wLZYPJY/rPj/mZPUdKufsTh8DRyO0ghVRru/azqSXAy3sz7Ow+/5CF7YC03QuOr6BRsqHj/2i0AmwfaL6YX3JwVG8VDVcAXO0dcKE9cVHc/laFrVJHLXDuTTp6scgsEsjtqpp3CwoJSLDQar0YEOPA70+IsBoJBwXk6sQ4tUpJ6GbT+Q/OIO2vjODFAlyn/XA8sjsp6zPg9GV4pRQzlFFZNusNafgejKW/o5TXZmvwwBDzgEW2Fc5ptc0I0ED9ZAhgyGUHhWJun+dlDl5vLdU/OlzUepp7lidYIFd99+mmrXXSPoLefTfJiLkRq6NmKkv6zJqU3OqrNNq9R4MKnwahsk+Pu99Fzdno8HMDUNaFHklLsbDjFsIrIDuOm7vpGcUA8USfY6SSHLNU/MNq6FYu8fmxrg5es/RXKuTNUkMWlKWvjvp+Wd0ASJTDKPj3i+3xgEP6SW/exVnbzxJ5QXSzBMCXDqUoen4GDLas7VXSdLHSvHLsZwpNJjKGX0aVgUVAd5lHaLAGcjkAN5qrA6czCQgWt/P8zxcNmhpuYD2revM3zdzN/TPknHSrQ4SF9qWnSw9P9EKdZRIVdzEKUCSNn2RYgaDBCFzdGLlhr8QsxQfr+Wy3Xjtp7Lk7V3gupdxWO4+R2Ev76+iQbha7aRJIO15FMaw2t8lZRt+/WQkm1S3mTtF+ENWCp1+lZ0yN+4yIxJf4o7pFXdWdNtSdICajqD1GVn3BNYG6vG/v/qG+o8vLpuA47usjZAN2J9XG26X5xh3DS6+tBC9jo7CUq/VTOsPxkoqqEJxPxPYiwRv/VlvzZRzhz5rivm836dDqfaGsWcLBQlTFCTjLQ61icEUugUloiZHh+u4Yy8/i9335eeYBBls+4X2bJXMDtR0xtH/1lYj5zEaFZ0YEqlc8U7Aiw2dZe0wCmrt+c3dv54jC7IKzt3HwMV9EmFEHPdjEZOgzVxQyYi/EOx4cN5kSNxV/o6AuL7ISg3gNbcnFUIGsVPCPMxXeQzJlqOTUChKmXWBjluzG1CwxrwbxhHD5g1YVdOVOsHXvlw8HhQ1sza7bwYS6jmDsommLysz9g0IuJKL45AftKX8nkcpCHlmJu7YaDVb38eF3zH8QzP2dFOqAyKB6LUZ6His5i6UNJAE9t1EHDps5OkYrBnv5FnDDRgApGxeBBbBGMdlTxbAHSO5dmceZwGi9nFn7gpJ2F3PYR195w+P83rCH81WjzvEMYIEDRkhzR71r+ADC8rWlRmk5axs2duoD/V73KnE1Q1uIuhwsIbyVnzwYzxixgAEE5C2xFwjnZqCvZaQ89tqP+y2idIHc3aq3rStcUL5/RI1B2OMCcLxYZlUOIFgBLVjeP7hjivr+/Nxh5xJz1tz4wljHTzdoj3tWG5yaQyR8IH0BuVl2j0RYFobSeQWS1cB1ynCyEx/d7Wzu/+fW3vCoTyHMe32mrDfSnnFFzk2tdh6FnnooLEsu+N18gunIDtabZ+IfuLkSANQ9DRieC9cJZaGcrboov4hlQfxkzNTbVnq8I/7nlNlvgDb+qWeQ0OcIN6ouGclKu2oIUMK9ICf95RG7F8EtfniPbzqGer/D6zgoC/Qzct5k8eALYzkBcx+Ug2eK/va8wPH9aDP6I7GNkuCy27r57hWlGvBAPPcKoUTQV7C//+ipNUYhqY15fhiA+V1z/qPsbPF4olnm903RkbY70rmSxMYVTqtsREMJbMrxAuySqE8USuaBfc3yFMADDP8JjW4NKV2FL4UbkivIKb3I2NRqDsbFeWrD8fIjUOKy1FeXKNC+EDV3MPd2D4TdP8SOHQ6wq50uP11x5nftefC4ECIcw1+f8mIsPFFmMY4/OrMTyZlHME0WWYM6G6Cqo9OvAEIxcO1Mfsm3BsQ2C1LxK6Jq1RmZQsAVdL5SejaV8W9qPVoIVuPWq+M70NNDSszIHr3CoS+/52ru+ZmoTlehpiLdh56u1WA/pvcsHsligbmml+Hts1Xd+WwET1N8kygvPa+XF9Pl/wjB6JQiyTOZQYuRt14w+rbD271LYNRUOjnoxtk8hZMip/KJ0+sZ1WK+rJcQ0mknGZQqLf7fB1pgCvxQB+ljf/ylLot9ck9mjxP5s1OjOnFq2BUHc6bl6H0yZF11irSvP+p/M9xHPMXsdpxTKlDU0gICghlCR+7S96/vQgSYBop1nrFH4MnQMqs/l1wXWzKcLyi8iQUHwD55cgJZXg64nEHwzj0d/d2YrmshD9r8lyiHg7q4FWehKu4e6HSCniUcuPaqv9gaFc5NL0QWe3t79Sso4YHRNFtiEYBwSr5JcyfZwb/NP6t99xbef8DI7c76tSXDpmkPqXftQQnBDpOhJa15dFYJ6WzeiNPIcgzMQRyy0IRz3rGUdiBAXMpL/oTO5cBaGMSPMDJP/Q950ZCQNpbXo0rLYwzkdcIfxhTTbQ24LGZlZBjgXPNhNmg+b5fseQ/cWHgbWt8xL0dYJeS/Tk3viya7amqlZC1U6HxcL4EMyFqHfwZZF8/3fWz9ZXZ9b2XE7FnFUxLwGeo82rPRoghkayWARWl6u1rTf01x+OB4jjFYp/dM0QPeVCb3g5x5ioc9jwPth2tshVnQBSqlBl33zh+QjmHO/UESPO4vJQluhLiEO4xA/Syrbfj65V47mHgJH8DatpCPVdg1723vpHM3cTmTwH1wmjbd0eGWVdeiaW+G/wT7ULLJ+KUyhvQ0uD1eNro6jIZV/IX6nXQktgP3InRJLomB7hZAFr53xr2/WSvLhSlKDArLlx+v1YZPuMnFi8jn9PdnOydulQnLt7V5NVn4r9V5nLBQZewfcPBPdei919eabihN3kQkjXQxqriZJ99JtOJabYQrfi7wgLGysPTEQmHK9V/LVQWxaox5Bdat2kef2X9C7bwL+RLz2Z/iuxor1zPC8r/qXMshptPxNLclsfJy4EERcBCfc7x+DOcXMqTvMtXu88GNeZpH7QpmAs5fRY8MbCmxLzlGaXADQ7hQAdlcNPYW9tWZ+obz/6pxnfivFJdZcSs99vFJX+IHaufA1jOc2hCELMy+rArqwqW7ssc6EqYj/VAuv1LulBm4OEf80My3chV0rkB/4YzT12PoujuC68dhB77EvvBxsd1XLqJhn0cAnAwnSzyIsUIKKHtN0Gu7UNcZcWLyTAB2jqJ/5Ih3wZGWfz4esSUchUKnfBe5Pybm/5mhQ4B0SQADLhMkxGiCotiTDgNds97EKFnIX1l1keubrv6Lfnoftllb2tRhAJ900qAi4mr7SM8GBCd6FUcOEdbG9f77NN5iAzne1ZXqyMCV92p69mD6vUYkQfAJo+GG0ojYxYh4u5fo4UIQi3H2yJyP013Oyh3lhB/ywrRzPVZ3ZQRX5qYvkjotmNWyIKuruEr3pX1yvcfpcLcM8Bo5Hi7JA4Uw3qHhN560fZjVETZOjbigVyj3XJAJ88m2Rl5e5pNf8BhceB6xO6IpBqwUPE7i0f482Plc9Bot0+tKp8SxfujQty0kWQ29pZMSqSgc78ZxusSzfOrhgRInVjS69nHRA+3uoin8TNEZRhOH563U8jz/bDV+H5kLgm8zcl+KHTcp9ekeF/iblY2BvYVljnzD/JtiZEOkUnLF/kApJiBj+B8jHXeP5mtCDTX+7Dl2nceUZM2L0QvN0qN+/m/HMbE/yKFDLCsnn5L9fCbw+jV94K9DJI9stXmLij8Hk9a0dCX8TzOGmvKxL+4UfNhLCWj5j96uJk1C5SKqccM3kr5t+4psyFROBO9WlKLpmj3pFk5KEEJwCGOyqkilT1saM5iQyQwCK1M9oGk7+6l/TxcdyfZiM0yjAO4F7X7mlgEH82Lx9HB5OMm5aBp/uWckBpM/ZkcwgX7TMIKuxulZiA/RIXh6B0/Uf8RH/k40tDMcRZQECmxtFe0KTsZgcXBRD+UL+VP8UACnX5KwRQWw7smyNAXr09Y72lde7OH1UgjzOHt4hDTxM2BrwP4wrsdw2T6DrwIRipPHbJon8EmTNK4BLxc75kOkwgjrjywNwhZJCWGZv7I6LFNMs9srQyBc782/RHjzECrBXwfMfiDnga2lLDviFvbL3Ff/nPX0dTHkwE+pMYeVqISpN/rEq2n/5F2Axf99HKvzu6oGBnNBFlf9IvOo5t18ikSicSNiFiS9A3+G6jaPG5DdeT6/vcYbzNxQ3vKe7mp0ro9xZI7H2nGVdUqgYN2XikbJsj1FQTkdIhdl+ErFKOhOor398s/DWLmSoisYXnyj6llvEzZBlsR1MKYsthxQDLc+v9IMMELx1Xnb2Qp35Tx4c+/8hNROcR2LTq9/GmaWMQ8kIzc9jXhs7b+YgPpkii3smPKbZAe55LDxc8XBWpZk08kSKpETfP3ors3nyID+Ihy2xrWAdCZ2gH2o2k1IjpW1rXubsLoValS4bmX3LGseM46tsb5Ne2kDuY/dt2RuPAVDWmkOh9XhDXZoJCdYXV+Y4mUAao0qocqqCu5Cf905897cEr20bwbPIvCaOEtk6j1hhNLv+6G2vklEyfBFE/3akpkvMQ9YNSW4F1JcyLI4PEgSm8slGb3RIT/a1ZNmGD12RKyVMw6IHTPbIbuhk3LsmJ+p8SigeyApJeWDLGFhkJ/m/x/Ih/sXMW73+rheA2gO1YuVd6+YxqPkED5/+WVdt0aof4WuR19/bWj84g3HwIS/juznB4SGXvBPxcfam9cIzH/k/yKiHHbF3WPmpsAFjEd4jnFRt0EvqAEBzA3kQZZlcP0aF8/NNrUKpUauQ5rk5LIXqYqY0C7m2s4I5IMIEG9ofjWhS9QMAEbmuZ8Hjic7Ni/CWeWQOFqrLWcJg/Y09ZbbzRbEAHgI1xrA54A5YGSNV5ZRliQUIuSzp48rWq0yo96WgorUgLNRuRTCiNfPJ/kx6CWLmGAH9ZE1sJbrffiOr6MK0VaJ+aS5tmhwdz6X8WGz6XVnQNH4KTWhNkioM0aGgtfTtcZhZzVR0YOtsu64Rd9wY/vI6njVo9hOTraPEeE088YSSS/JAsv284lzCXdnjivF76DAArSgXZ5zkUSPUWY3d4PjkpuRFXeUYaNd71OD5DbR6BeaJRnPbDuvnJaKdinS4KFG5+e6b3sMzeo0zpNjXMo7RglSxLHiJiDVFmMjLlJNFBXEdY5u52X1DB/zH0HOE3UJMDLGdb9TYZSe7vYhZsAxUWWTFyMG3Qn1MwLihTGjSCL7wbLvGjnd1vECoURChFrl3qC26aPOkMo6UCzY07d+LaroeVojcvsSlWlx3Ve9F/FPIkc8oJbJvGsDzEfgdhNbS5P/m03nFLGkJ1O/m+RuJCRdwetUpYpUxZt5DEKSc5c81d1DjoX8i0dCawAjNoHdy4vLCMt2bNpmKRvTLzxLEay6xxc+mMixbt3Zn/750lzqSZs7E6JgzknG2ITOCrjJ9DQHNmVCQCfNaZ0YGkPlPbQOjBqVdeQInTVs8UQjlklAtHhQzaCbJ+PptqiMudWUGpLWzSlviHYNpDFGJeuhvL5174X2VYudzy3Lu042iAIQQTsiv5nh4Z1/VI3bVtXCR7rY6o3QkLQt1OuQxAO31dElLd2zyopK+cRMaIeyaAOf9TONG0fN/VQT65PanbeJqAxnJs3ZTTfwNp8TiYLK6PwFX4gxwKhzzlTPepdTzQpyb3ix8/fu9AZelxEcs3YLANZhnvtR56KBPIS1s3tCGGdC4x09oQ5I4r2vAsp06RNzYA/zuCzpp4ek4Xt6sHI6E8yaHCGlgaYgsK6Lfw66X4BxivXcwOwDnX9zxHzRKFlHzyXsXbi8PXEBtQJRGRDIEdv/gOte0FRydDQK29jBVD4BGIHk+C3ZCZyCeAOKIYCG4yIJLRd+FKBtBnXsO3hovAASFniMZQNChpGzt18AV/fgM3hcmEFJwVCqf5m1eLoI7znJO5uLVehpIkoAAt0Em1VcvXhaCQCeX+VksJbr6kM9iAPZI4VypJivWtc43GiAr1voQcUAlDfpEAAAA" },
        rainbow: { kind: "member", name: "Margaret", color: "#C58B36", avatar: "data:image/webp;base64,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" }
    };
    const seedRoots = ["a", "b", "c"];
    const seedStructure = [
        ["a", "mommy"], ["a", "yes"], ["a", "group"], ["group", "mommy"], ["group", "yes"],
        ["b", "circuit"], ["c", "rainbow"]
    ];
    const seedRelationships = [["a", "b", "related"], ["b", "c", "sibling"], ["c", "a", "associated"], ["c", "group", "trusts"], ["group", "c", "trusts"]];
    const demoAccountId = "demo-navigator-account";
    const accountNodeId = "account";
    const accountPathKey = "account:" + demoAccountId;
    const anchors = ["system", "group", "place"];
    /** Every render owns its own model. Fixtures remain immutable across demo visits. */
    function createModel() {
        const objects = Object.fromEntries(Object.entries(seedObjects).map(([id, object]) => [id, { ...object }]));
        // The account is a navigation scope, never an anchor or relationship endpoint.
        objects[accountNodeId] = { kind: "account", name: "My account" };
        const roots = [...seedRoots], structure = seedStructure.map(edge => [...edge]);
        const relationships = seedRelationships.map(edge => [...edge]);
        let sequence = 0;
        const children = id => id === accountNodeId ? [...roots] :
            structure.filter(([parent]) => parent === id).map(([, child]) => child);
        const heading = id => id === accountNodeId ? objects[id].name :
            objects[id].kind[0].toUpperCase() + objects[id].kind.slice(1) + ": " + objects[id].name;
        const memberIds = id => id === accountNodeId ? Object.keys(objects).filter(key => objects[key].kind === "member") :
            objects[id].kind === "member" ? [id] : children(id).filter(child => objects[child].kind === "member");
        function rows() {
            const result = [];
            function visit(id, parentPathKey) {
                const pathKey = parentPathKey ? parentPathKey + "/" + id : "demo:" + id;
                const object = objects[id];
                result.push({ pathKey, parentPathKey, objectType: object.kind, objectId: id,
                    anchorName: object.name, nodeLabel: object.name, header: false });
                children(id).forEach(child => visit(child, pathKey));
            }
            roots.forEach(id => visit(id, null));
            return result;
        }
        function snapshot(selectedId, occurrence) {
            const all = rows();
            // The shared anchor dialog supplies its own "This account" destination.
            // Keep the account out of the anchor rows to avoid duplicate account entries.
            if (selectedId === accountNodeId) {
                return { accountId: demoAccountId, selectedPathKey: accountPathKey, rows: all };
            }
            const current = all.find(row => row.pathKey === occurrence && row.objectId === selectedId)
                || all.find(row => row.objectId === selectedId);
            return { accountId: demoAccountId, selectedPathKey: current?.pathKey || "", rows: all };
        }
        function add(kind, request) {
            const fail = status => ({ error: true, status });
            if (kind !== "member" && !anchors.includes(kind)) return fail("Invalid demo item type.");
            if (request.accountId && request.accountId !== demoAccountId) return fail("Invalid demo account.");
            const name = typeof request.displayName === "string" ? request.displayName.trim() : "";
            if (!name) return fail("Name is required.");
            const target = request.destination;
            if (!target) return fail("Select a destination.");
            const standalone = kind !== "member" && target.objectType === "account" &&
                target.objectId === demoAccountId && target.pathKey === accountPathKey;
            const parent = standalone ? null : rows().find(row => row.pathKey === target.pathKey &&
                row.objectId === target.objectId && row.objectType === target.objectType && anchors.includes(row.objectType));
            if (!standalone && !parent) return fail("Select a valid demo anchor.");
            const color = request.color;
            if (!/^#[0-9a-f]{6}$/i.test(color || "")) return fail("Select a valid color.");
            if (!["inherit", "1", "2", "3"].includes(String(request.visibility)) ||
                !["inherit", "viewer", "editor", "manager", "owner"].includes(request.permission)) {
                return fail("Select valid visibility and permission.");
            }
            const id = "added-" + (++sequence);
            objects[id] = { kind, name, color, description: request.description || "",
                pronouns: request.pronouns || "", visibility: String(request.visibility), permission: request.permission,
                avatar: request.avatarObjectUrl || "", fronting: false };
            if (parent) structure.push([parent.objectId, id]); else roots.push(id);
            return { created: true, id, pathKey: parent ? parent.pathKey + "/" + id : "demo:" + id,
                status: kind[0].toUpperCase() + kind.slice(1) + " added to the demo." };
        }
        return { objects, roots, structure, relationships, children, heading, memberIds, snapshot, add };
    }
    let dispose = null;

    function unmount() {
        if (dispose) { const cleanup = dispose; dispose = null; cleanup(); }
    }

    function element(tag, className, content) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (content !== undefined) node.textContent = content;
        return node;
    }
    const namespace = "http://www.w3.org/2000/svg";
    function svgElement(tag, attrs) {
        const node = document.createElementNS(namespace, tag);
        Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, String(value)));
        return node;
    }

    /** Draw a deterministic, tall layout for the sample map, with angle-corrected labels. */
    function graphLayout(width, model = createModel()) {
        const { objects, structure, relationships } = model;
        width = Math.max(320, width);
        const nodeWidth = Math.min(116, Math.max(100, width * 0.39));
        const left = Math.max(nodeWidth / 2 + 20, width * 0.23), right = width * 0.75, groupX = width * 0.63;
        const halfHeight = id => objects[id].kind === "member" ? 17 : 21;
        const nodes = { a: [left, 95], b: [left, 305], c: [left, 435], group: [groupX, 155],
            mommy: [right, 25], yes: [right, 230], circuit: [right, 350], rainbow: [right, 480] };
        // Keep the original eight-node sample layout. Give each new object its
        // own row below that layout, with room for its containment edge.
        const additions = Object.keys(objects).filter(id => id !== accountNodeId && !(id in nodes));
        additions.forEach((id, index) => {
            const parent = structure.find(edge => edge[1] === id)?.[0];
            const parentX = parent && nodes[parent] ? nodes[parent][0] : right;
            nodes[id] = [parentX > width / 2 ? left : right, 560 + index * 95];
        });
        const edges = structure.map(([from, to]) => {
            const [a, b] = nodes[from], [c, d] = nodes[to];
            const dx = c - a, dy = d - b, length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
            const trim = id => Math.min(
                Math.abs(ux) > 0.001 ? nodeWidth / 2 / Math.abs(ux) : Infinity,
                Math.abs(uy) > 0.001 ? halfHeight(id) / Math.abs(uy) : Infinity);
            const start = trim(from), end = trim(to);
            const x1 = a + ux * start, y1 = b + uy * start, x2 = c - ux * end, y2 = d - uy * end;
            let angle = Math.atan2(dy, dx) * 180 / Math.PI;
            if (angle > 90) angle -= 180;
            if (angle < -90) angle += 180;
            return { from, to, kind: "structure", type: objects[to].kind === "member" ? "member" : "contains",
                d: `M${x1} ${y1} L${x2} ${y2}`, x: (x1 + x2) / 2, y: (y1 + y2) / 2, angle };
        });
        const returnX = 8;
        // Route the reciprocal trust statements through separate lanes between the
        // two columns so neither arrow is drawn on top of the other.
        const harmonyRight = left + nodeWidth / 2;
        const corridor = right - nodeWidth / 2 - harmonyRight;
        const trustOutX = harmonyRight + corridor * 0.32;
        const trustInX = harmonyRight + corridor * 0.72;
        edges.push(
            { from: "a", to: "b", kind: "relationship", type: relationships[0][2], d: `M${left} 116 L${left} 284`, x: left, y: 200, angle: 90 },
            { from: "b", to: "c", kind: "relationship", type: relationships[1][2], d: `M${left} 326 L${left} 414`, x: left, y: 370, angle: 90 },
            { from: "c", to: "a", kind: "relationship", type: relationships[2][2], d: `M${left - nodeWidth / 2} 435 Q${returnX} 435 ${returnX} 412 L${returnX} 117 Q${returnX} 95 ${left - nodeWidth / 2} 95`, x: returnX, y: 264.5, angle: -90 },
            { from: "c", to: "group", kind: "relationship", type: relationships[3][2], d: `M${harmonyRight} 425 Q${trustOutX} 425 ${trustOutX} 409 L${trustOutX} 206 Q${trustOutX} 187 ${groupX - 12} 176`, x: trustOutX, y: 267, angle: -90 },
            { from: "group", to: "c", kind: "relationship", type: relationships[4][2], d: `M${groupX + 12} 176 Q${trustInX} 187 ${trustInX} 206 L${trustInX} 423 Q${trustInX} 445 ${harmonyRight} 445`, x: trustInX, y: 387, angle: 90 });
        return { nodes, edges, nodeWidth, width, height: 510 + additions.length * 95 };
    }

    function render(host) {
        unmount();
        const model = createModel();
        const { objects, relationships, children, heading, memberIds } = model;
        const controller = new AbortController();
        const signal = controller.signal;
        const listen = (node, event, handler) => node.addEventListener(event, handler, { signal });
        const button = (className, text, action) => {
            const node = element("button", className, text);
            node.type = "button";
            if (action) node.addEventListener("click", action);
            return node;
        };
        const root = element("section", "app-page pb-navigator-demo");
        root.setAttribute("aria-label", "Navigator Demo");
        const header = element("header", "app-page-header pb-demo-header");
        header.append(element("h2", "output-heading member-page-title", "Members"), element("span", "pb-demo-sample", "Sample data"));
        const body = element("div", "app-page-body pb-demo-body");
        const workspace = element("div", "pb-demo-workspace");
        const nav = element("aside", "member-systems-panel pb-demo-nav");
        nav.setAttribute("aria-label", "Plural map navigator");
        const shared = window.PluralBridge.memberToolbar;
        let pinned = true, panelOpen = true, showArchived = false;
        const directions = { outgoing: true, incoming: true };
        const settings = shared.createMembersSettingsButton({
            getShowArchived: () => showArchived,
            setShowArchived: value => {
                showArchived = value;
                cards.classList.toggle("hide-archived-members", !value);
            }
        });
        const toolbar = shared.createMemberToolbar({
            settingsButton: settings,
            isSystemPanelOpen: true,
            toggleAddMember: () => addDialogs.open("member", toolbar.querySelector(".member-toolbar-add-trigger")),
            toggleAddSystem: () => addDialogs.open("system", toolbar.querySelector(".member-toolbar-add-trigger")),
            toggleAddGroup: () => addDialogs.open("group", toolbar.querySelector(".member-toolbar-add-trigger")),
            toggleAddPlace: () => addDialogs.open("place", toolbar.querySelector(".member-toolbar-add-trigger")),
            toggleSystemPanel: () => {
                if (panelOpen) { pinned = false; panelOpen = false; }
                else panelOpen = true;
                syncPanel();
            },
            onRelationshipDirection: (direction, checked) => {
                directions[direction] = checked;
                paintRelationshipVisibility();
            }
        });
        const navHeader = shared.createNavigatorHeader({
            pinned,
            onPin: () => {
                pinned = !pinned;
                panelOpen = pinned;
                syncPanel();
            },
            onExpandAll: () => {
                const all = Object.keys(objects).filter(id => children(id).length);
                const collapse = all.every(id => expanded.has(id));
                expanded.clear();
                if (!collapse) all.forEach(id => expanded.add(id));
                paintTree();
            }
        });
        const modeControls = element("div", "pb-demo-mode");
        modeControls.setAttribute("role", "group");
        modeControls.setAttribute("aria-label", "Navigator presentation");
        const treeButton = button("pb-demo-mode-button", "Tree", () => setMode("tree"));
        const graphButton = button("pb-demo-mode-button", "Graph", () => setMode("graph"));
        modeControls.append(treeButton, graphButton);
        const tree = element("div", "pb-demo-tree");
        tree.setAttribute("role", "region");
        tree.setAttribute("aria-label", "Scrollable plural map tree");
        tree.tabIndex = 0;
        const graphPanel = element("div", "pb-demo-graph-panel");
        const graph = element("div", "pb-demo-graph");
        graph.setAttribute("aria-label", "Graph of sample places, systems, groups and members");
        const svg = svgElement("svg", { "aria-hidden": true });
        const nodeLayer = element("div", "pb-demo-nodes");
        graph.append(svg, nodeLayer);
        const legend = element("div", "pb-demo-legend");
        legend.append(element("span", "", "→ Relationship"), element("span", "", "┄ Membership / containment"));
        const graphAccount = button("pb-demo-tree-node pb-demo-graph-account", undefined, () => select(accountNodeId));
        graphAccount.dataset.demoObject = accountNodeId;
        graphAccount.dataset.kind = "account";
        const accountIcon = icon(accountNodeId);
        if (accountIcon) graphAccount.appendChild(accountIcon);
        graphAccount.appendChild(element("span", "", heading(accountNodeId)));
        const graphScroll = element("div", "pb-demo-graph-scroll");
        graphScroll.setAttribute("role", "region");
        graphScroll.setAttribute("aria-label", "Scrollable plural map graph");
        graphScroll.tabIndex = 0;
        graphScroll.append(graph, legend);
        graphPanel.append(graphAccount, graphScroll);
        nav.append(navHeader, modeControls, tree, graphPanel);
        const divider = button("pb-demo-divider");
        divider.setAttribute("role", "separator");
        divider.setAttribute("aria-orientation", "vertical");
        divider.setAttribute("aria-label", "Resize navigator");
        divider.appendChild(element("span", "pb-demo-grip"));
        const content = element("section", "pb-demo-content");
        content.setAttribute("aria-label", "Member cards");
        const title = element("h3", "pb-demo-selection");
        title.setAttribute("aria-live", "polite");
        const cards = element("div", "pb-demo-cards");
        cards.setAttribute("role", "region");
        cards.setAttribute("aria-label", "Scrollable member cards");
        cards.tabIndex = 0;
        content.append(title, cards);
        workspace.append(nav, divider, content);
        body.append(workspace);
        root.append(header, toolbar, body);
        host.appendChild(root);

        let selected = "a", selectedPath = "demo:a", mode = "graph", percent = 38, observer = null, dragging = null;
        const expanded = new Set([accountNodeId, "a", "b", "c", "group"]);
        // Fronting belongs to the sample member, not an occurrence or a view.
        const memberCards = window.PluralBridge.demoMemberCards.create(objects, paintMemberChange);
        const addDialogs = window.PluralBridge.members.createAddItemSession({
            readMapSnapshot: () => model.snapshot(selected, selectedPath),
            currentAccountId: () => demoAccountId,
            createMember: request => createItem("member", request),
            createAnchor: (kind, request) => createItem(kind, request)
        });
        function createItem(kind, request) {
            const outcome = model.add(kind, request);
            if (!outcome.created) return outcome;
            const path = outcome.pathKey.replace(/^demo:/, "").split("/");
            expanded.add(accountNodeId);
            path.slice(0, -1).forEach(id => expanded.add(id));
            selected = outcome.id;
            selectedPath = outcome.pathKey;
            previousGraphWidth = 0;
            paintTree();
            renderCards();
            if (mode === "graph") paintGraph();
            return outcome;
        }
        // Repaint only selection state when a selection changes, so a keyboard-focused node remains focused.
        function paintSelection() {
            for (const node of root.querySelectorAll("[data-demo-object]")) {
                node.setAttribute("aria-pressed", String(node.dataset.demoObject === selected));
            }
        }
        function select(id, occurrence) {
            selected = id;
            selectedPath = model.snapshot(id, occurrence).selectedPathKey;
            paintSelection(); paintRelationshipVisibility(); renderCards();
        }
        function paintRelationshipVisibility() {
            const { outgoing, incoming } = directions;
            for (const row of tree.querySelectorAll(".pb-demo-tree-relation")) {
                row.hidden = row.dataset.direction === "outgoing" ? !outgoing : !incoming;
            }
            // A graph edge is shared by both endpoints. Both directions restore the full map;
            // a single direction is relative to the selected object.
            for (const edge of [...svg.querySelectorAll(".pb-demo-relationship"), ...svg.querySelectorAll(".pb-demo-label-relationship")]) {
                const visible = (outgoing && incoming) || (outgoing && edge.dataset.from === selected) || (incoming && edge.dataset.to === selected);
                edge.style.display = visible ? "" : "none";
            }
        }
        function applyMemberColor(node, id) {
            if (objects[id].kind === "member") node.style.setProperty("--pb-demo-member-color", memberCards.getColor(id));
            else if (objects[id].color) {
                node.style.setProperty("--pb-demo-anchor-color", objects[id].color);
                node.classList.add("pb-demo-colored-anchor");
            }
        }
        function paintMemberChange(id) {
            // Update every occurrence in place without touching selection,
            // graph geometry, focus or tree expansion.
            for (const node of root.querySelectorAll("[data-demo-object]")) {
                if (node.dataset.demoObject === id) {
                    applyMemberColor(node, id);
                    if (node.classList.contains("pb-demo-graph-node")) {
                        node.textContent = objects[id].name;
                        node.setAttribute("aria-label", heading(id));
                    } else {
                        node.querySelector("span").textContent = heading(id);
                    }
                }
            }
            if (selected === id) title.textContent = heading(id);
        }
        function icon(id) {
            const treeApi = window.PluralBridge.dialogTree;
            return treeApi && typeof treeApi.dialogOutlineIcon === "function" ? treeApi.dialogOutlineIcon(objects[id].kind) : null;
        }
        function paintTree() {
            tree.replaceChildren();
            function add(id, level, parentPath) {
                const path = id === accountNodeId ? accountPathKey :
                    parentPath && parentPath !== accountPathKey ? parentPath + "/" + id : "demo:" + id;
                const descendants = children(id), row = element("div", "pb-demo-row");
                row.style.setProperty("--indent", `${level * 12}px`);
                if (descendants.length) {
                    const open = expanded.has(id);
                    const toggle = button("pb-demo-twisty", open ? "▾" : "▸", () => {
                        expanded.has(id) ? expanded.delete(id) : expanded.add(id); paintTree();
                    });
                    toggle.setAttribute("aria-label", (open ? "Collapse " : "Expand ") + heading(id));
                    toggle.setAttribute("aria-expanded", String(open));
                    row.appendChild(toggle);
                } else row.appendChild(element("span", "pb-demo-tree-spacer"));
                const name = button("pb-demo-tree-node", undefined, () => select(id, path));
                name.dataset.demoObject = id;
                name.dataset.kind = objects[id].kind;
                applyMemberColor(name, id);
                const graphic = icon(id);
                if (graphic) name.appendChild(graphic);
                name.appendChild(element("span", "", heading(id)));
                row.appendChild(name); tree.appendChild(row);
                relationships.forEach(([from, to, type]) => {
                    if (from !== id && to !== id) return;
                    const line = element("div", "pb-demo-tree-relation", type + (from === id ? " → " + objects[to].name : " ← " + objects[from].name));
                    line.dataset.direction = from === id ? "outgoing" : "incoming";
                    // Name begins after the chevron, icon and their gaps; offset relationship rows one further level.
                    line.style.setProperty("--indent", `${level * 12 + 56}px`);
                    tree.appendChild(line);
                });
                if (expanded.has(id)) descendants.forEach(child => add(child, level + 1, path));
            }
            add(accountNodeId, 0, null);
            const expand = navHeader.querySelector(".member-systems-expand-all");
            const allExpanded = Object.keys(objects).filter(id => children(id).length).every(id => expanded.has(id));
            const label = allExpanded ? "Collapse all" : "Expand all";
            expand.setAttribute("aria-label", label);
            expand.title = label;
            expand.querySelector(".member-tree-chevron").classList.toggle("is-expanded", allExpanded);
            paintSelection();
            paintRelationshipVisibility();
        }
        function renderCards() {
            title.textContent = heading(selected);
            memberCards.render(cards, memberIds(selected));
        }
        let previousGraphWidth = 0;
        function paintGraph() {
            const width = graph.clientWidth;
            if (!width || width === previousGraphWidth) return;
            previousGraphWidth = width;
            const layout = graphLayout(width, model);
            graph.style.height = layout.height + "px";
            svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
            svg.replaceChildren(); nodeLayer.replaceChildren();
            const defs = svgElement("defs", {}), marker = svgElement("marker", { id: "pb-demo-arrow", markerWidth: 7, markerHeight: 7, refX: 6, refY: 3, orient: "auto", markerUnits: "userSpaceOnUse" });
            marker.appendChild(svgElement("path", { d: "M0 0L6 3L0 6Z", class: "pb-demo-arrow" })); defs.appendChild(marker); svg.appendChild(defs);
            layout.edges.forEach(edge => {
                const path = svgElement("path", { d: edge.d, class: "pb-demo-edge pb-demo-" + edge.kind, ...(edge.kind === "relationship" ? { "marker-end": "url(#pb-demo-arrow)" } : {}) });
                if (edge.kind === "relationship") { path.dataset.from = edge.from; path.dataset.to = edge.to; }
                svg.appendChild(path);
            });
            layout.edges.forEach(edge => {
                const label = svgElement("text", { x: edge.x, y: edge.y, transform: `rotate(${edge.angle} ${edge.x} ${edge.y})`, "text-anchor": "middle", "dominant-baseline": "central", class: "pb-demo-edge-label pb-demo-label-" + edge.kind });
                if (edge.kind === "relationship") { label.dataset.from = edge.from; label.dataset.to = edge.to; }
                label.textContent = edge.type; svg.appendChild(label);
            });
            Object.entries(layout.nodes).forEach(([id, [x, y]]) => {
                const node = button("pb-demo-graph-node", objects[id].kind === "member" ? objects[id].name : heading(id), () => select(id));
                node.dataset.demoObject = id; node.dataset.kind = objects[id].kind;
                node.style.left = `${x}px`; node.style.top = `${y}px`;
                node.style.width = `${layout.nodeWidth}px`;
                applyMemberColor(node, id);
                node.setAttribute("aria-label", heading(id)); nodeLayer.appendChild(node);
            });
            paintSelection();
            paintRelationshipVisibility();
        }
        function syncPanel() {
            nav.hidden = !panelOpen;
            divider.hidden = !panelOpen || !pinned;
            workspace.classList.toggle("pb-demo-nav-hidden", !panelOpen);
            workspace.classList.toggle("pb-demo-nav-overlay", panelOpen && !pinned);
            const pin = navHeader.querySelector(".member-systems-pin-button");
            const label = pinned ? "Unpin panel" : "Pin panel";
            pin.setAttribute("aria-pressed", String(pinned));
            pin.setAttribute("aria-label", label);
            pin.title = label;
            pin.querySelector(".member-systems-pin-icon").classList.toggle("is-unpinned", !pinned);
            shared.setTreeToggleVisible(toolbar.querySelector(".member-toolbar-tree-toggle"), panelOpen);
            if (panelOpen && mode === "graph") paintGraph();
        }
        listen(document, "pointerdown", event => {
            if (panelOpen && !pinned && !nav.contains(event.target) && !toolbar.contains(event.target)) {
                panelOpen = false; syncPanel();
            }
        });
        listen(document, "keydown", event => {
            if (event.key === "Escape" && panelOpen && !pinned) { panelOpen = false; syncPanel(); }
        });
        function setMode(next) {
            mode = next;
            tree.hidden = mode !== "tree"; graphPanel.hidden = mode !== "graph";
            treeButton.setAttribute("aria-pressed", String(mode === "tree")); graphButton.setAttribute("aria-pressed", String(mode === "graph"));
            if (mode === "graph") paintGraph();
        }
        function setWidth(value) {
            const width = workspace.clientWidth;
            if (!width) return;
            const min = Math.max(16, Math.min(46, Math.ceil(148 / width * 100)));
            const max = Math.max(min, Math.min(72, Math.floor((width - 158) / width * 100)));
            percent = Math.min(max, Math.max(min, Math.round(value)));
            workspace.style.setProperty("--pb-demo-width", `${percent}%`);
            divider.setAttribute("aria-valuemin", String(min)); divider.setAttribute("aria-valuemax", String(max)); divider.setAttribute("aria-valuenow", String(percent));
            divider.setAttribute("aria-valuetext", `${percent}% navigator width`);
            if (mode === "graph") paintGraph();
        }
        listen(divider, "pointerdown", event => {
            if (event.button !== 0) return;
            dragging = event.pointerId; divider.setPointerCapture(dragging); event.preventDefault();
        });
        listen(divider, "pointermove", event => {
            if (dragging !== event.pointerId) return;
            const rect = workspace.getBoundingClientRect();
            if (rect.width) setWidth((event.clientX - rect.left) / rect.width * 100);
        });
        for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) listen(divider, event, () => { dragging = null; });
        listen(divider, "keydown", event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault(); setWidth(percent + (event.key === "ArrowLeft" ? -2 : 2));
        });
        dispose = () => { controller.abort(); addDialogs.dispose(); shared.releaseAddMenuHandlers(); if (observer) observer.disconnect(); root.remove(); };
        if (typeof ResizeObserver === "function") {
            observer = new ResizeObserver(() => setWidth(percent)); observer.observe(workspace); observer.observe(graph);
        } else listen(window, "resize", () => setWidth(percent));
        paintTree(); renderCards(); setWidth(percent); setMode(mode); syncPanel();
        return root;
    }

    return { render, unmount, graphLayout };
})();
